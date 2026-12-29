import type { QueryClient, QueryKey } from '@tanstack/react-query'

/**
 * Show a change at once, before the server has answered: spread into `useMutation`.
 *
 * The cached data is changed straight away. If the request fails it goes back to how it was, and in
 * either case it is then read again, so the screen always ends up showing what the server has.
 * Only for changes that are easy to put back. Deleting a history or an account still waits.
 */
export function optimistic<Data, Vars = void>(client: QueryClient, queryKey: QueryKey, change: (data: Data, vars: Vars) => Data) {
  return {
    onMutate: async (vars: Vars): Promise<{ before?: Data }> => {
      await client.cancelQueries({ queryKey, exact: true }) // an answer already on its way would undo it
      const before = client.getQueryData<Data>(queryKey)
      if (before !== undefined) client.setQueryData<Data>(queryKey, change(before, vars))
      return { before }
    },
    onError: (_error: Error, _vars: Vars, context?: { before?: Data }) => {
      if (context?.before !== undefined) client.setQueryData<Data>(queryKey, context.before)
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey })
    },
  }
}
