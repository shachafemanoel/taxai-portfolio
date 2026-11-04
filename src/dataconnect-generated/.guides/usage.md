# Basic Usage

Always prioritize using a supported framework over using the generated SDK
directly. Supported frameworks simplify the developer experience and help ensure
best practices are followed.




### React
For each operation, there is a wrapper hook that can be used to call the operation.

Here are all of the hooks that get generated:
```ts
import { useGetUser, useUpsertUser, useListInvoices, useCreateInvoice, useUpdateInvoice, useListExpenses, useCreateExpense } from '@dataconnect/generated/react';
// The types of these hooks are available in react/index.d.ts

const { data, isPending, isSuccess, isError, error } = useGetUser();

const { data, isPending, isSuccess, isError, error } = useUpsertUser(upsertUserVars);

const { data, isPending, isSuccess, isError, error } = useListInvoices(listInvoicesVars);

const { data, isPending, isSuccess, isError, error } = useCreateInvoice(createInvoiceVars);

const { data, isPending, isSuccess, isError, error } = useUpdateInvoice(updateInvoiceVars);

const { data, isPending, isSuccess, isError, error } = useListExpenses(listExpensesVars);

const { data, isPending, isSuccess, isError, error } = useCreateExpense(createExpenseVars);

```

Here's an example from a different generated SDK:

```ts
import { useListAllMovies } from '@dataconnect/generated/react';

function MyComponent() {
  const { isLoading, data, error } = useListAllMovies();
  if(isLoading) {
    return <div>Loading...</div>
  }
  if(error) {
    return <div> An Error Occurred: {error} </div>
  }
}

// App.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MyComponent from './my-component';

function App() {
  const queryClient = new QueryClient();
  return <QueryClientProvider client={queryClient}>
    <MyComponent />
  </QueryClientProvider>
}
```



## Advanced Usage
If a user is not using a supported framework, they can use the generated SDK directly.

Here's an example of how to use it with the first 5 operations:

```js
import { getUser, upsertUser, listInvoices, createInvoice, updateInvoice, listExpenses, createExpense } from '@dataconnect/generated';


// Operation GetUser: 
const { data } = await GetUser(dataConnect);

// Operation UpsertUser:  For variables, look at type UpsertUserVars in ../index.d.ts
const { data } = await UpsertUser(dataConnect, upsertUserVars);

// Operation ListInvoices:  For variables, look at type ListInvoicesVars in ../index.d.ts
const { data } = await ListInvoices(dataConnect, listInvoicesVars);

// Operation CreateInvoice:  For variables, look at type CreateInvoiceVars in ../index.d.ts
const { data } = await CreateInvoice(dataConnect, createInvoiceVars);

// Operation UpdateInvoice:  For variables, look at type UpdateInvoiceVars in ../index.d.ts
const { data } = await UpdateInvoice(dataConnect, updateInvoiceVars);

// Operation ListExpenses:  For variables, look at type ListExpensesVars in ../index.d.ts
const { data } = await ListExpenses(dataConnect, listExpensesVars);

// Operation CreateExpense:  For variables, look at type CreateExpenseVars in ../index.d.ts
const { data } = await CreateExpense(dataConnect, createExpenseVars);


```