import { useContext, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  transactions,
  categories as categoriesApi,
  categoryGroups as categoryGroupsApi,
  accounts as accountsApi,
} from '@/lib/api'
import { extractApiError } from '@/lib/api-errors'
import { invalidateFinancialQueries } from '@/lib/invalidate-queries'
import { WorkspaceContext } from '@/contexts/workspace-context'
import { TransactionDrillDown, type DrillDownFilter } from '@/components/transaction-drill-down'
import { TransactionDialog, type SaveAction, type TransactionSavePayload } from '@/components/transaction-dialog'
import type { Transaction, TransactionApplyScope } from '@/types'

/**
 * The transactions behind the Money Map category the user clicked, listed
 * under the chart. A row opens the transaction dialog, so a miscategorized
 * row can be fixed in place; saving refreshes the map and the list.
 */
export function MoneyMapTransactions({
  filter,
  onClose,
}: {
  filter: DrillDownFilter | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const canWrite = useContext(WorkspaceContext)?.canWrite ?? false
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [editQueue, setEditQueue] = useState<Transaction[]>([])
  const [loadingNext, setLoadingNext] = useState(false)
  // Only the latest open request wins; closing the dialog moves it on too.
  const openRequest = useRef(0)

  const { data: categoriesList } = useQuery({
    queryKey: ['categories'],
    queryFn: () => categoriesApi.list(),
    enabled: !!filter,
  })
  const { data: categoryGroupsList } = useQuery({
    queryKey: ['categoryGroups'],
    queryFn: () => categoryGroupsApi.list(),
    enabled: !!filter,
  })
  const { data: accountsList } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => accountsApi.list(),
    enabled: !!filter,
  })

  // Shared rows belong to another workspace and can't be re-read here.
  const refreshTx = (tx: Transaction) => (tx.is_shared ? Promise.resolve(tx) : transactions.get(tx.id))

  const openTransaction = async (tx: Transaction, queue: Transaction[]) => {
    const request = ++openRequest.current
    try {
      const fresh = await refreshTx(tx)
      if (request !== openRequest.current) return
      setEditQueue(queue)
      setEditingTx(fresh)
    } catch (err) {
      if (request === openRequest.current) toast.error(extractApiError(err, t('common.error')))
    }
  }

  const closeDialog = () => {
    openRequest.current++
    setLoadingNext(false)
    setEditingTx(null)
    setEditQueue([])
  }

  const nextInQueue = (id: string) => {
    const index = editQueue.findIndex((tx) => tx.id === id)
    return index >= 0 ? editQueue[index + 1] : undefined
  }

  const openNextAfterSave = async (id: string, request: number) => {
    setLoadingNext(true)
    let index = editQueue.findIndex((tx) => tx.id === id)
    while (index >= 0 && ++index < editQueue.length) {
      try {
        const fresh = await refreshTx(editQueue[index])
        if (request !== openRequest.current) return
        setLoadingNext(false)
        setEditingTx(fresh)
        return
      } catch (err) {
        // A row deleted since the list loaded is skipped.
        if ((err as { response?: { status?: number } })?.response?.status === 404) continue
        if (request === openRequest.current) toast.error(extractApiError(err, t('common.error')))
        break
      }
    }
    if (request === openRequest.current) closeDialog()
  }

  const updateMutation = useMutation({
    mutationFn: ({ id, ...data }: TransactionSavePayload & { id: string; action?: SaveAction }) => {
      // `action` only steers what happens after the save; it is not a field.
      const payload = { ...data }
      delete payload.action
      return transactions.update(id, payload)
    },
    onMutate: () => openRequest.current,
    onSuccess: (_saved, { id, action }, request) => {
      invalidateFinancialQueries(queryClient)
      if (request !== openRequest.current) return
      if (action === 'saveAndNext') void openNextAfterSave(id, request)
      else closeDialog()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (payload: { id: string; applyTo?: TransactionApplyScope }) =>
      transactions.delete(payload.id, payload.applyTo ?? 'this'),
    onSuccess: () => {
      invalidateFinancialQueries(queryClient)
      closeDialog()
    },
  })

  const unlinkTransferMutation = useMutation({
    mutationFn: (pairId: string) => transactions.unlinkTransfer(pairId),
    onSuccess: () => {
      invalidateFinancialQueries(queryClient)
      closeDialog()
    },
  })

  const quickCategorizeMutation = useMutation({
    mutationFn: ({ tx, categoryId }: { tx: Transaction; categoryId: string }) =>
      transactions.update(tx.id, { category_id: categoryId }),
    onSuccess: () => {
      invalidateFinancialQueries(queryClient)
      toast.success(t('dashboard.quickCategorized'))
    },
    onError: (err: unknown) => toast.error(extractApiError(err, t('common.error'))),
  })

  return (
    <>
      <TransactionDrillDown
        inline
        filter={filter}
        onClose={() => { closeDialog(); onClose() }}
        onTransactionClick={canWrite ? openTransaction : undefined}
        quickCategorize={canWrite ? {
          categories: categoriesList ?? [],
          groups: categoryGroupsList ?? [],
          onCategorize: (tx, categoryId) => quickCategorizeMutation.mutateAsync({ tx, categoryId }),
        } : undefined}
        accounts={accountsList}
      />

      <TransactionDialog
        open={!!editingTx}
        onClose={closeDialog}
        transaction={editingTx}
        hasNext={!!editingTx && !!nextInQueue(editingTx.id)}
        categories={categoriesList ?? []}
        categoryGroups={categoryGroupsList ?? []}
        accounts={accountsList ?? []}
        onSave={(data, _recurring, _installment, _files, action) => {
          if (editingTx) updateMutation.mutate({ id: editingTx.id, ...data, action })
        }}
        onDelete={editingTx ? (applyTo) => deleteMutation.mutate({ id: editingTx.id, applyTo }) : undefined}
        onUnlinkTransfer={(pairId) => unlinkTransferMutation.mutate(pairId)}
        loading={updateMutation.isPending || loadingNext || deleteMutation.isPending || unlinkTransferMutation.isPending}
        error={updateMutation.error ? extractApiError(updateMutation.error) : deleteMutation.error ? extractApiError(deleteMutation.error) : null}
        isSynced={editingTx?.source === 'sync'}
      />
    </>
  )
}
