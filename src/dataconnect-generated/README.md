# Generated TypeScript README
This README will guide you through the process of using the generated JavaScript SDK package for the connector `example`. It will also provide examples on how to use your generated SDK to call your Data Connect queries and mutations.

**If you're looking for the `React README`, you can find it at [`dataconnect-generated/react/README.md`](./react/README.md)**

***NOTE:** This README is generated alongside the generated SDK. If you make changes to this file, they will be overwritten when the SDK is regenerated.*

# Table of Contents
- [**Overview**](#generated-javascript-readme)
- [**Accessing the connector**](#accessing-the-connector)
  - [*Connecting to the local Emulator*](#connecting-to-the-local-emulator)
- [**Queries**](#queries)
  - [*GetUser*](#getuser)
  - [*ListInvoices*](#listinvoices)
  - [*ListExpenses*](#listexpenses)
- [**Mutations**](#mutations)
  - [*UpsertUser*](#upsertuser)
  - [*CreateInvoice*](#createinvoice)
  - [*UpdateInvoice*](#updateinvoice)
  - [*CreateExpense*](#createexpense)

# Accessing the connector
A connector is a collection of Queries and Mutations. One SDK is generated for each connector - this SDK is generated for the connector `example`. You can find more information about connectors in the [Data Connect documentation](https://firebase.google.com/docs/data-connect#how-does).

You can use this generated SDK by importing from the package `@dataconnect/generated` as shown below. Both CommonJS and ESM imports are supported.

You can also follow the instructions from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#set-client).

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig } from '@dataconnect/generated';

const dataConnect = getDataConnect(connectorConfig);
```

## Connecting to the local Emulator
By default, the connector will connect to the production service.

To connect to the emulator, you can use the following code.
You can also follow the emulator instructions from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#instrument-clients).

```typescript
import { connectDataConnectEmulator, getDataConnect } from 'firebase/data-connect';
import { connectorConfig } from '@dataconnect/generated';

const dataConnect = getDataConnect(connectorConfig);
connectDataConnectEmulator(dataConnect, 'localhost', 9399);
```

After it's initialized, you can call your Data Connect [queries](#queries) and [mutations](#mutations) from your generated SDK.

# Queries

There are two ways to execute a Data Connect Query using the generated Web SDK:
- Using a Query Reference function, which returns a `QueryRef`
  - The `QueryRef` can be used as an argument to `executeQuery()`, which will execute the Query and return a `QueryPromise`
- Using an action shortcut function, which returns a `QueryPromise`
  - Calling the action shortcut function will execute the Query and return a `QueryPromise`

The following is true for both the action shortcut function and the `QueryRef` function:
- The `QueryPromise` returned will resolve to the result of the Query once it has finished executing
- If the Query accepts arguments, both the action shortcut function and the `QueryRef` function accept a single argument: an object that contains all the required variables (and the optional variables) for the Query
- Both functions can be called with or without passing in a `DataConnect` instance as an argument. If no `DataConnect` argument is passed in, then the generated SDK will call `getDataConnect(connectorConfig)` behind the scenes for you.

Below are examples of how to use the `example` connector's generated functions to execute each query. You can also follow the examples from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#using-queries).

## GetUser
You can execute the `GetUser` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
getUser(options?: ExecuteQueryOptions): QueryPromise<GetUserData, undefined>;

interface GetUserRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<GetUserData, undefined>;
}
export const getUserRef: GetUserRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
getUser(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<GetUserData, undefined>;

interface GetUserRef {
  ...
  (dc: DataConnect): QueryRef<GetUserData, undefined>;
}
export const getUserRef: GetUserRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the getUserRef:
```typescript
const name = getUserRef.operationName;
console.log(name);
```

### Variables
The `GetUser` query has no variables.
### Return Type
Recall that executing the `GetUser` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `GetUserData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface GetUserData {
  user?: {
    displayName: string;
    email?: string | null;
    googleDriveFolderId?: string | null;
    gmailRefreshToken?: string | null;
  };
}
```
### Using `GetUser`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, getUser } from '@dataconnect/generated';


// Call the `getUser()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await getUser();

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await getUser(dataConnect);

console.log(data.user);

// Or, you can use the `Promise` API.
getUser().then((response) => {
  const data = response.data;
  console.log(data.user);
});
```

### Using `GetUser`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, getUserRef } from '@dataconnect/generated';


// Call the `getUserRef()` function to get a reference to the query.
const ref = getUserRef();

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = getUserRef(dataConnect);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.user);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.user);
});
```

## ListInvoices
You can execute the `ListInvoices` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
listInvoices(vars?: ListInvoicesVariables, options?: ExecuteQueryOptions): QueryPromise<ListInvoicesData, ListInvoicesVariables>;

interface ListInvoicesRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars?: ListInvoicesVariables): QueryRef<ListInvoicesData, ListInvoicesVariables>;
}
export const listInvoicesRef: ListInvoicesRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
listInvoices(dc: DataConnect, vars?: ListInvoicesVariables, options?: ExecuteQueryOptions): QueryPromise<ListInvoicesData, ListInvoicesVariables>;

interface ListInvoicesRef {
  ...
  (dc: DataConnect, vars?: ListInvoicesVariables): QueryRef<ListInvoicesData, ListInvoicesVariables>;
}
export const listInvoicesRef: ListInvoicesRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the listInvoicesRef:
```typescript
const name = listInvoicesRef.operationName;
console.log(name);
```

### Variables
The `ListInvoices` query has an optional argument of type `ListInvoicesVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface ListInvoicesVariables {
  periodStart?: DateString | null;
  periodEnd?: DateString | null;
}
```
### Return Type
Recall that executing the `ListInvoices` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `ListInvoicesData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface ListInvoicesData {
  invoices: ({
    id: UUIDString;
    invoiceNumber?: string | null;
    vendorName: string;
    amount: number;
    currency: string;
    invoiceDate: DateString;
    status: string;
    aiStatus?: string | null;
    needsReview?: boolean | null;
    googleDriveFileId?: string | null;
  } & Invoice_Key)[];
}
```
### Using `ListInvoices`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, listInvoices, ListInvoicesVariables } from '@dataconnect/generated';

// The `ListInvoices` query has an optional argument of type `ListInvoicesVariables`:
const listInvoicesVars: ListInvoicesVariables = {
  periodStart: ..., // optional
  periodEnd: ..., // optional
};

// Call the `listInvoices()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await listInvoices(listInvoicesVars);
// Variables can be defined inline as well.
const { data } = await listInvoices({ periodStart: ..., periodEnd: ..., });
// Since all variables are optional for this query, you can omit the `ListInvoicesVariables` argument.
const { data } = await listInvoices();

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await listInvoices(dataConnect, listInvoicesVars);

console.log(data.invoices);

// Or, you can use the `Promise` API.
listInvoices(listInvoicesVars).then((response) => {
  const data = response.data;
  console.log(data.invoices);
});
```

### Using `ListInvoices`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, listInvoicesRef, ListInvoicesVariables } from '@dataconnect/generated';

// The `ListInvoices` query has an optional argument of type `ListInvoicesVariables`:
const listInvoicesVars: ListInvoicesVariables = {
  periodStart: ..., // optional
  periodEnd: ..., // optional
};

// Call the `listInvoicesRef()` function to get a reference to the query.
const ref = listInvoicesRef(listInvoicesVars);
// Variables can be defined inline as well.
const ref = listInvoicesRef({ periodStart: ..., periodEnd: ..., });
// Since all variables are optional for this query, you can omit the `ListInvoicesVariables` argument.
const ref = listInvoicesRef();

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = listInvoicesRef(dataConnect, listInvoicesVars);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.invoices);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.invoices);
});
```

## ListExpenses
You can execute the `ListExpenses` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
listExpenses(vars?: ListExpensesVariables, options?: ExecuteQueryOptions): QueryPromise<ListExpensesData, ListExpensesVariables>;

interface ListExpensesRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars?: ListExpensesVariables): QueryRef<ListExpensesData, ListExpensesVariables>;
}
export const listExpensesRef: ListExpensesRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
listExpenses(dc: DataConnect, vars?: ListExpensesVariables, options?: ExecuteQueryOptions): QueryPromise<ListExpensesData, ListExpensesVariables>;

interface ListExpensesRef {
  ...
  (dc: DataConnect, vars?: ListExpensesVariables): QueryRef<ListExpensesData, ListExpensesVariables>;
}
export const listExpensesRef: ListExpensesRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the listExpensesRef:
```typescript
const name = listExpensesRef.operationName;
console.log(name);
```

### Variables
The `ListExpenses` query has an optional argument of type `ListExpensesVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface ListExpensesVariables {
  periodStart?: DateString | null;
  periodEnd?: DateString | null;
}
```
### Return Type
Recall that executing the `ListExpenses` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `ListExpensesData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface ListExpensesData {
  expenses: ({
    id: UUIDString;
    description?: string | null;
    vendorName?: string | null;
    amount: number;
    currency: string;
    date: DateString;
    category?: string | null;
    aiStatus?: string | null;
    needsReview?: boolean | null;
  } & Expense_Key)[];
}
```
### Using `ListExpenses`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, listExpenses, ListExpensesVariables } from '@dataconnect/generated';

// The `ListExpenses` query has an optional argument of type `ListExpensesVariables`:
const listExpensesVars: ListExpensesVariables = {
  periodStart: ..., // optional
  periodEnd: ..., // optional
};

// Call the `listExpenses()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await listExpenses(listExpensesVars);
// Variables can be defined inline as well.
const { data } = await listExpenses({ periodStart: ..., periodEnd: ..., });
// Since all variables are optional for this query, you can omit the `ListExpensesVariables` argument.
const { data } = await listExpenses();

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await listExpenses(dataConnect, listExpensesVars);

console.log(data.expenses);

// Or, you can use the `Promise` API.
listExpenses(listExpensesVars).then((response) => {
  const data = response.data;
  console.log(data.expenses);
});
```

### Using `ListExpenses`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, listExpensesRef, ListExpensesVariables } from '@dataconnect/generated';

// The `ListExpenses` query has an optional argument of type `ListExpensesVariables`:
const listExpensesVars: ListExpensesVariables = {
  periodStart: ..., // optional
  periodEnd: ..., // optional
};

// Call the `listExpensesRef()` function to get a reference to the query.
const ref = listExpensesRef(listExpensesVars);
// Variables can be defined inline as well.
const ref = listExpensesRef({ periodStart: ..., periodEnd: ..., });
// Since all variables are optional for this query, you can omit the `ListExpensesVariables` argument.
const ref = listExpensesRef();

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = listExpensesRef(dataConnect, listExpensesVars);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.expenses);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.expenses);
});
```

# Mutations

There are two ways to execute a Data Connect Mutation using the generated Web SDK:
- Using a Mutation Reference function, which returns a `MutationRef`
  - The `MutationRef` can be used as an argument to `executeMutation()`, which will execute the Mutation and return a `MutationPromise`
- Using an action shortcut function, which returns a `MutationPromise`
  - Calling the action shortcut function will execute the Mutation and return a `MutationPromise`

The following is true for both the action shortcut function and the `MutationRef` function:
- The `MutationPromise` returned will resolve to the result of the Mutation once it has finished executing
- If the Mutation accepts arguments, both the action shortcut function and the `MutationRef` function accept a single argument: an object that contains all the required variables (and the optional variables) for the Mutation
- Both functions can be called with or without passing in a `DataConnect` instance as an argument. If no `DataConnect` argument is passed in, then the generated SDK will call `getDataConnect(connectorConfig)` behind the scenes for you.

Below are examples of how to use the `example` connector's generated functions to execute each mutation. You can also follow the examples from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#using-mutations).

## UpsertUser
You can execute the `UpsertUser` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
upsertUser(vars: UpsertUserVariables): MutationPromise<UpsertUserData, UpsertUserVariables>;

interface UpsertUserRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpsertUserVariables): MutationRef<UpsertUserData, UpsertUserVariables>;
}
export const upsertUserRef: UpsertUserRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
upsertUser(dc: DataConnect, vars: UpsertUserVariables): MutationPromise<UpsertUserData, UpsertUserVariables>;

interface UpsertUserRef {
  ...
  (dc: DataConnect, vars: UpsertUserVariables): MutationRef<UpsertUserData, UpsertUserVariables>;
}
export const upsertUserRef: UpsertUserRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the upsertUserRef:
```typescript
const name = upsertUserRef.operationName;
console.log(name);
```

### Variables
The `UpsertUser` mutation requires an argument of type `UpsertUserVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface UpsertUserVariables {
  displayName: string;
  email?: string | null;
  googleDriveFolderId?: string | null;
  gmailRefreshToken?: string | null;
}
```
### Return Type
Recall that executing the `UpsertUser` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `UpsertUserData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface UpsertUserData {
  user_upsert: User_Key;
}
```
### Using `UpsertUser`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, upsertUser, UpsertUserVariables } from '@dataconnect/generated';

// The `UpsertUser` mutation requires an argument of type `UpsertUserVariables`:
const upsertUserVars: UpsertUserVariables = {
  displayName: ..., 
  email: ..., // optional
  googleDriveFolderId: ..., // optional
  gmailRefreshToken: ..., // optional
};

// Call the `upsertUser()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await upsertUser(upsertUserVars);
// Variables can be defined inline as well.
const { data } = await upsertUser({ displayName: ..., email: ..., googleDriveFolderId: ..., gmailRefreshToken: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await upsertUser(dataConnect, upsertUserVars);

console.log(data.user_upsert);

// Or, you can use the `Promise` API.
upsertUser(upsertUserVars).then((response) => {
  const data = response.data;
  console.log(data.user_upsert);
});
```

### Using `UpsertUser`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, upsertUserRef, UpsertUserVariables } from '@dataconnect/generated';

// The `UpsertUser` mutation requires an argument of type `UpsertUserVariables`:
const upsertUserVars: UpsertUserVariables = {
  displayName: ..., 
  email: ..., // optional
  googleDriveFolderId: ..., // optional
  gmailRefreshToken: ..., // optional
};

// Call the `upsertUserRef()` function to get a reference to the mutation.
const ref = upsertUserRef(upsertUserVars);
// Variables can be defined inline as well.
const ref = upsertUserRef({ displayName: ..., email: ..., googleDriveFolderId: ..., gmailRefreshToken: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = upsertUserRef(dataConnect, upsertUserVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.user_upsert);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.user_upsert);
});
```

## CreateInvoice
You can execute the `CreateInvoice` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
createInvoice(vars: CreateInvoiceVariables): MutationPromise<CreateInvoiceData, CreateInvoiceVariables>;

interface CreateInvoiceRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateInvoiceVariables): MutationRef<CreateInvoiceData, CreateInvoiceVariables>;
}
export const createInvoiceRef: CreateInvoiceRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
createInvoice(dc: DataConnect, vars: CreateInvoiceVariables): MutationPromise<CreateInvoiceData, CreateInvoiceVariables>;

interface CreateInvoiceRef {
  ...
  (dc: DataConnect, vars: CreateInvoiceVariables): MutationRef<CreateInvoiceData, CreateInvoiceVariables>;
}
export const createInvoiceRef: CreateInvoiceRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the createInvoiceRef:
```typescript
const name = createInvoiceRef.operationName;
console.log(name);
```

### Variables
The `CreateInvoice` mutation requires an argument of type `CreateInvoiceVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface CreateInvoiceVariables {
  invoiceNumber?: string | null;
  vendorName: string;
  amount: number;
  vatAmount?: number | null;
  totalAmount: number;
  currency?: string | null;
  invoiceDate: DateString;
  googleDriveFileId?: string | null;
  driveFileUrl?: string | null;
  status?: string | null;
  aiStatus?: string | null;
  dueDate?: DateString | null;
  description?: string | null;
  category?: string | null;
  documentType?: string | null;
  branch?: string | null;
  address?: string | null;
  paymentMethods?: string | null;
  fileChecksum?: string | null;
}
```
### Return Type
Recall that executing the `CreateInvoice` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `CreateInvoiceData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface CreateInvoiceData {
  invoice_insert: Invoice_Key;
}
```
### Using `CreateInvoice`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, createInvoice, CreateInvoiceVariables } from '@dataconnect/generated';

// The `CreateInvoice` mutation requires an argument of type `CreateInvoiceVariables`:
const createInvoiceVars: CreateInvoiceVariables = {
  invoiceNumber: ..., // optional
  vendorName: ..., 
  amount: ..., 
  vatAmount: ..., // optional
  totalAmount: ..., 
  currency: ..., // optional
  invoiceDate: ..., 
  googleDriveFileId: ..., // optional
  driveFileUrl: ..., // optional
  status: ..., // optional
  aiStatus: ..., // optional
  dueDate: ..., // optional
  description: ..., // optional
  category: ..., // optional
  documentType: ..., // optional
  branch: ..., // optional
  address: ..., // optional
  paymentMethods: ..., // optional
  fileChecksum: ..., // optional
};

// Call the `createInvoice()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await createInvoice(createInvoiceVars);
// Variables can be defined inline as well.
const { data } = await createInvoice({ invoiceNumber: ..., vendorName: ..., amount: ..., vatAmount: ..., totalAmount: ..., currency: ..., invoiceDate: ..., googleDriveFileId: ..., driveFileUrl: ..., status: ..., aiStatus: ..., dueDate: ..., description: ..., category: ..., documentType: ..., branch: ..., address: ..., paymentMethods: ..., fileChecksum: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await createInvoice(dataConnect, createInvoiceVars);

console.log(data.invoice_insert);

// Or, you can use the `Promise` API.
createInvoice(createInvoiceVars).then((response) => {
  const data = response.data;
  console.log(data.invoice_insert);
});
```

### Using `CreateInvoice`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, createInvoiceRef, CreateInvoiceVariables } from '@dataconnect/generated';

// The `CreateInvoice` mutation requires an argument of type `CreateInvoiceVariables`:
const createInvoiceVars: CreateInvoiceVariables = {
  invoiceNumber: ..., // optional
  vendorName: ..., 
  amount: ..., 
  vatAmount: ..., // optional
  totalAmount: ..., 
  currency: ..., // optional
  invoiceDate: ..., 
  googleDriveFileId: ..., // optional
  driveFileUrl: ..., // optional
  status: ..., // optional
  aiStatus: ..., // optional
  dueDate: ..., // optional
  description: ..., // optional
  category: ..., // optional
  documentType: ..., // optional
  branch: ..., // optional
  address: ..., // optional
  paymentMethods: ..., // optional
  fileChecksum: ..., // optional
};

// Call the `createInvoiceRef()` function to get a reference to the mutation.
const ref = createInvoiceRef(createInvoiceVars);
// Variables can be defined inline as well.
const ref = createInvoiceRef({ invoiceNumber: ..., vendorName: ..., amount: ..., vatAmount: ..., totalAmount: ..., currency: ..., invoiceDate: ..., googleDriveFileId: ..., driveFileUrl: ..., status: ..., aiStatus: ..., dueDate: ..., description: ..., category: ..., documentType: ..., branch: ..., address: ..., paymentMethods: ..., fileChecksum: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = createInvoiceRef(dataConnect, createInvoiceVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.invoice_insert);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.invoice_insert);
});
```

## UpdateInvoice
You can execute the `UpdateInvoice` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
updateInvoice(vars: UpdateInvoiceVariables): MutationPromise<UpdateInvoiceData, UpdateInvoiceVariables>;

interface UpdateInvoiceRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateInvoiceVariables): MutationRef<UpdateInvoiceData, UpdateInvoiceVariables>;
}
export const updateInvoiceRef: UpdateInvoiceRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
updateInvoice(dc: DataConnect, vars: UpdateInvoiceVariables): MutationPromise<UpdateInvoiceData, UpdateInvoiceVariables>;

interface UpdateInvoiceRef {
  ...
  (dc: DataConnect, vars: UpdateInvoiceVariables): MutationRef<UpdateInvoiceData, UpdateInvoiceVariables>;
}
export const updateInvoiceRef: UpdateInvoiceRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the updateInvoiceRef:
```typescript
const name = updateInvoiceRef.operationName;
console.log(name);
```

### Variables
The `UpdateInvoice` mutation requires an argument of type `UpdateInvoiceVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface UpdateInvoiceVariables {
  id: UUIDString;
  invoiceNumber?: string | null;
  vendorName?: string | null;
  amount?: number | null;
  vatAmount?: number | null;
  totalAmount?: number | null;
  currency?: string | null;
  invoiceDate?: DateString | null;
  status?: string | null;
  aiStatus?: string | null;
  dueDate?: DateString | null;
  description?: string | null;
  category?: string | null;
  documentType?: string | null;
  branch?: string | null;
  address?: string | null;
  paymentMethods?: string | null;
  needsReview?: boolean | null;
  deletedAt?: TimestampString | null;
}
```
### Return Type
Recall that executing the `UpdateInvoice` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `UpdateInvoiceData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface UpdateInvoiceData {
  invoice_update?: Invoice_Key | null;
}
```
### Using `UpdateInvoice`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, updateInvoice, UpdateInvoiceVariables } from '@dataconnect/generated';

// The `UpdateInvoice` mutation requires an argument of type `UpdateInvoiceVariables`:
const updateInvoiceVars: UpdateInvoiceVariables = {
  id: ..., 
  invoiceNumber: ..., // optional
  vendorName: ..., // optional
  amount: ..., // optional
  vatAmount: ..., // optional
  totalAmount: ..., // optional
  currency: ..., // optional
  invoiceDate: ..., // optional
  status: ..., // optional
  aiStatus: ..., // optional
  dueDate: ..., // optional
  description: ..., // optional
  category: ..., // optional
  documentType: ..., // optional
  branch: ..., // optional
  address: ..., // optional
  paymentMethods: ..., // optional
  needsReview: ..., // optional
  deletedAt: ..., // optional
};

// Call the `updateInvoice()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await updateInvoice(updateInvoiceVars);
// Variables can be defined inline as well.
const { data } = await updateInvoice({ id: ..., invoiceNumber: ..., vendorName: ..., amount: ..., vatAmount: ..., totalAmount: ..., currency: ..., invoiceDate: ..., status: ..., aiStatus: ..., dueDate: ..., description: ..., category: ..., documentType: ..., branch: ..., address: ..., paymentMethods: ..., needsReview: ..., deletedAt: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await updateInvoice(dataConnect, updateInvoiceVars);

console.log(data.invoice_update);

// Or, you can use the `Promise` API.
updateInvoice(updateInvoiceVars).then((response) => {
  const data = response.data;
  console.log(data.invoice_update);
});
```

### Using `UpdateInvoice`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, updateInvoiceRef, UpdateInvoiceVariables } from '@dataconnect/generated';

// The `UpdateInvoice` mutation requires an argument of type `UpdateInvoiceVariables`:
const updateInvoiceVars: UpdateInvoiceVariables = {
  id: ..., 
  invoiceNumber: ..., // optional
  vendorName: ..., // optional
  amount: ..., // optional
  vatAmount: ..., // optional
  totalAmount: ..., // optional
  currency: ..., // optional
  invoiceDate: ..., // optional
  status: ..., // optional
  aiStatus: ..., // optional
  dueDate: ..., // optional
  description: ..., // optional
  category: ..., // optional
  documentType: ..., // optional
  branch: ..., // optional
  address: ..., // optional
  paymentMethods: ..., // optional
  needsReview: ..., // optional
  deletedAt: ..., // optional
};

// Call the `updateInvoiceRef()` function to get a reference to the mutation.
const ref = updateInvoiceRef(updateInvoiceVars);
// Variables can be defined inline as well.
const ref = updateInvoiceRef({ id: ..., invoiceNumber: ..., vendorName: ..., amount: ..., vatAmount: ..., totalAmount: ..., currency: ..., invoiceDate: ..., status: ..., aiStatus: ..., dueDate: ..., description: ..., category: ..., documentType: ..., branch: ..., address: ..., paymentMethods: ..., needsReview: ..., deletedAt: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = updateInvoiceRef(dataConnect, updateInvoiceVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.invoice_update);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.invoice_update);
});
```

## CreateExpense
You can execute the `CreateExpense` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
createExpense(vars: CreateExpenseVariables): MutationPromise<CreateExpenseData, CreateExpenseVariables>;

interface CreateExpenseRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateExpenseVariables): MutationRef<CreateExpenseData, CreateExpenseVariables>;
}
export const createExpenseRef: CreateExpenseRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
createExpense(dc: DataConnect, vars: CreateExpenseVariables): MutationPromise<CreateExpenseData, CreateExpenseVariables>;

interface CreateExpenseRef {
  ...
  (dc: DataConnect, vars: CreateExpenseVariables): MutationRef<CreateExpenseData, CreateExpenseVariables>;
}
export const createExpenseRef: CreateExpenseRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the createExpenseRef:
```typescript
const name = createExpenseRef.operationName;
console.log(name);
```

### Variables
The `CreateExpense` mutation requires an argument of type `CreateExpenseVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface CreateExpenseVariables {
  description?: string | null;
  vendorName?: string | null;
  amount: number;
  vatAmount?: number | null;
  totalAmount: number;
  currency?: string | null;
  date: DateString;
  category?: string | null;
  aiStatus?: string | null;
  driveFileId?: string | null;
  invoiceNumber?: string | null;
  documentType?: string | null;
  paymentMethod?: string | null;
  cardLastFour?: string | null;
  installments?: number | null;
  withholdingTax?: number | null;
}
```
### Return Type
Recall that executing the `CreateExpense` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `CreateExpenseData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface CreateExpenseData {
  expense_insert: Expense_Key;
}
```
### Using `CreateExpense`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, createExpense, CreateExpenseVariables } from '@dataconnect/generated';

// The `CreateExpense` mutation requires an argument of type `CreateExpenseVariables`:
const createExpenseVars: CreateExpenseVariables = {
  description: ..., // optional
  vendorName: ..., // optional
  amount: ..., 
  vatAmount: ..., // optional
  totalAmount: ..., 
  currency: ..., // optional
  date: ..., 
  category: ..., // optional
  aiStatus: ..., // optional
  driveFileId: ..., // optional
  invoiceNumber: ..., // optional
  documentType: ..., // optional
  paymentMethod: ..., // optional
  cardLastFour: ..., // optional
  installments: ..., // optional
  withholdingTax: ..., // optional
};

// Call the `createExpense()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await createExpense(createExpenseVars);
// Variables can be defined inline as well.
const { data } = await createExpense({ description: ..., vendorName: ..., amount: ..., vatAmount: ..., totalAmount: ..., currency: ..., date: ..., category: ..., aiStatus: ..., driveFileId: ..., invoiceNumber: ..., documentType: ..., paymentMethod: ..., cardLastFour: ..., installments: ..., withholdingTax: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await createExpense(dataConnect, createExpenseVars);

console.log(data.expense_insert);

// Or, you can use the `Promise` API.
createExpense(createExpenseVars).then((response) => {
  const data = response.data;
  console.log(data.expense_insert);
});
```

### Using `CreateExpense`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, createExpenseRef, CreateExpenseVariables } from '@dataconnect/generated';

// The `CreateExpense` mutation requires an argument of type `CreateExpenseVariables`:
const createExpenseVars: CreateExpenseVariables = {
  description: ..., // optional
  vendorName: ..., // optional
  amount: ..., 
  vatAmount: ..., // optional
  totalAmount: ..., 
  currency: ..., // optional
  date: ..., 
  category: ..., // optional
  aiStatus: ..., // optional
  driveFileId: ..., // optional
  invoiceNumber: ..., // optional
  documentType: ..., // optional
  paymentMethod: ..., // optional
  cardLastFour: ..., // optional
  installments: ..., // optional
  withholdingTax: ..., // optional
};

// Call the `createExpenseRef()` function to get a reference to the mutation.
const ref = createExpenseRef(createExpenseVars);
// Variables can be defined inline as well.
const ref = createExpenseRef({ description: ..., vendorName: ..., amount: ..., vatAmount: ..., totalAmount: ..., currency: ..., date: ..., category: ..., aiStatus: ..., driveFileId: ..., invoiceNumber: ..., documentType: ..., paymentMethod: ..., cardLastFour: ..., installments: ..., withholdingTax: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = createExpenseRef(dataConnect, createExpenseVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.expense_insert);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.expense_insert);
});
```

