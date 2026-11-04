# Generated TypeScript README
This README will guide you through the process of using the generated JavaScript SDK package for the connector `taxai-connector`. It will also provide examples on how to use your generated SDK to call your Data Connect queries and mutations.

***NOTE:** This README is generated alongside the generated SDK. If you make changes to this file, they will be overwritten when the SDK is regenerated.*

# Table of Contents
- [**Overview**](#generated-javascript-readme)
- [**Accessing the connector**](#accessing-the-connector)
  - [*Connecting to the local Emulator*](#connecting-to-the-local-emulator)
- [**Queries**](#queries)
  - [*GetUserSettings*](#getusersettings)
  - [*ListInvoicesByUser*](#listinvoicesbyuser)
  - [*ListExpensesByUser*](#listexpensesbyuser)
- [**Mutations**](#mutations)
  - [*UpsertUserSettings*](#upsertusersettings)
  - [*UpsertUser*](#upsertuser)
  - [*CreateInvoice*](#createinvoice)
  - [*CreateExpense*](#createexpense)
  - [*UpdateInvoice*](#updateinvoice)
  - [*UpdateExpense*](#updateexpense)

# Accessing the connector
A connector is a collection of Queries and Mutations. One SDK is generated for each connector - this SDK is generated for the connector `taxai-connector`. You can find more information about connectors in the [Data Connect documentation](https://firebase.google.com/docs/data-connect#how-does).

You can use this generated SDK by importing from the package `@taxai/dataconnect` as shown below. Both CommonJS and ESM imports are supported.

You can also follow the instructions from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#set-client).

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig } from '@taxai/dataconnect';

const dataConnect = getDataConnect(connectorConfig);
```

## Connecting to the local Emulator
By default, the connector will connect to the production service.

To connect to the emulator, you can use the following code.
You can also follow the emulator instructions from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#instrument-clients).

```typescript
import { connectDataConnectEmulator, getDataConnect } from 'firebase/data-connect';
import { connectorConfig } from '@taxai/dataconnect';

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

Below are examples of how to use the `taxai-connector` connector's generated functions to execute each query. You can also follow the examples from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#using-queries).

## GetUserSettings
You can execute the `GetUserSettings` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [sdk/index.d.ts](./index.d.ts):
```typescript
getUserSettings(vars: GetUserSettingsVariables, options?: ExecuteQueryOptions): QueryPromise<GetUserSettingsData, GetUserSettingsVariables>;

interface GetUserSettingsRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetUserSettingsVariables): QueryRef<GetUserSettingsData, GetUserSettingsVariables>;
}
export const getUserSettingsRef: GetUserSettingsRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
getUserSettings(dc: DataConnect, vars: GetUserSettingsVariables, options?: ExecuteQueryOptions): QueryPromise<GetUserSettingsData, GetUserSettingsVariables>;

interface GetUserSettingsRef {
  ...
  (dc: DataConnect, vars: GetUserSettingsVariables): QueryRef<GetUserSettingsData, GetUserSettingsVariables>;
}
export const getUserSettingsRef: GetUserSettingsRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the getUserSettingsRef:
```typescript
const name = getUserSettingsRef.operationName;
console.log(name);
```

### Variables
The `GetUserSettings` query requires an argument of type `GetUserSettingsVariables`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface GetUserSettingsVariables {
  uid: string;
}
```
### Return Type
Recall that executing the `GetUserSettings` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `GetUserSettingsData`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface GetUserSettingsData {
  userSettings?: {
    googleRefreshToken?: string | null;
    googleAccessToken?: string | null;
    googleAuthorizedScopes?: string[] | null;
  };
}
```
### Using `GetUserSettings`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, getUserSettings, GetUserSettingsVariables } from '@taxai/dataconnect';

// The `GetUserSettings` query requires an argument of type `GetUserSettingsVariables`:
const getUserSettingsVars: GetUserSettingsVariables = {
  uid: ..., 
};

// Call the `getUserSettings()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await getUserSettings(getUserSettingsVars);
// Variables can be defined inline as well.
const { data } = await getUserSettings({ uid: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await getUserSettings(dataConnect, getUserSettingsVars);

console.log(data.userSettings);

// Or, you can use the `Promise` API.
getUserSettings(getUserSettingsVars).then((response) => {
  const data = response.data;
  console.log(data.userSettings);
});
```

### Using `GetUserSettings`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, getUserSettingsRef, GetUserSettingsVariables } from '@taxai/dataconnect';

// The `GetUserSettings` query requires an argument of type `GetUserSettingsVariables`:
const getUserSettingsVars: GetUserSettingsVariables = {
  uid: ..., 
};

// Call the `getUserSettingsRef()` function to get a reference to the query.
const ref = getUserSettingsRef(getUserSettingsVars);
// Variables can be defined inline as well.
const ref = getUserSettingsRef({ uid: ..., });

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = getUserSettingsRef(dataConnect, getUserSettingsVars);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.userSettings);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.userSettings);
});
```

## ListInvoicesByUser
You can execute the `ListInvoicesByUser` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [sdk/index.d.ts](./index.d.ts):
```typescript
listInvoicesByUser(vars: ListInvoicesByUserVariables, options?: ExecuteQueryOptions): QueryPromise<ListInvoicesByUserData, ListInvoicesByUserVariables>;

interface ListInvoicesByUserRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: ListInvoicesByUserVariables): QueryRef<ListInvoicesByUserData, ListInvoicesByUserVariables>;
}
export const listInvoicesByUserRef: ListInvoicesByUserRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
listInvoicesByUser(dc: DataConnect, vars: ListInvoicesByUserVariables, options?: ExecuteQueryOptions): QueryPromise<ListInvoicesByUserData, ListInvoicesByUserVariables>;

interface ListInvoicesByUserRef {
  ...
  (dc: DataConnect, vars: ListInvoicesByUserVariables): QueryRef<ListInvoicesByUserData, ListInvoicesByUserVariables>;
}
export const listInvoicesByUserRef: ListInvoicesByUserRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the listInvoicesByUserRef:
```typescript
const name = listInvoicesByUserRef.operationName;
console.log(name);
```

### Variables
The `ListInvoicesByUser` query requires an argument of type `ListInvoicesByUserVariables`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface ListInvoicesByUserVariables {
  uid: string;
}
```
### Return Type
Recall that executing the `ListInvoicesByUser` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `ListInvoicesByUserData`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface ListInvoicesByUserData {
  invoices: ({
    id: UUIDString;
    amount: number;
    vat: number;
    totalAmount: number;
    date: TimestampString;
    senderName: string;
    senderEmail?: string | null;
    taxId?: string | null;
    category?: string | null;
    paymentStatus: string;
    createdAt: TimestampString;
  } & Invoice_Key)[];
}
```
### Using `ListInvoicesByUser`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, listInvoicesByUser, ListInvoicesByUserVariables } from '@taxai/dataconnect';

// The `ListInvoicesByUser` query requires an argument of type `ListInvoicesByUserVariables`:
const listInvoicesByUserVars: ListInvoicesByUserVariables = {
  uid: ..., 
};

// Call the `listInvoicesByUser()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await listInvoicesByUser(listInvoicesByUserVars);
// Variables can be defined inline as well.
const { data } = await listInvoicesByUser({ uid: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await listInvoicesByUser(dataConnect, listInvoicesByUserVars);

console.log(data.invoices);

// Or, you can use the `Promise` API.
listInvoicesByUser(listInvoicesByUserVars).then((response) => {
  const data = response.data;
  console.log(data.invoices);
});
```

### Using `ListInvoicesByUser`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, listInvoicesByUserRef, ListInvoicesByUserVariables } from '@taxai/dataconnect';

// The `ListInvoicesByUser` query requires an argument of type `ListInvoicesByUserVariables`:
const listInvoicesByUserVars: ListInvoicesByUserVariables = {
  uid: ..., 
};

// Call the `listInvoicesByUserRef()` function to get a reference to the query.
const ref = listInvoicesByUserRef(listInvoicesByUserVars);
// Variables can be defined inline as well.
const ref = listInvoicesByUserRef({ uid: ..., });

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = listInvoicesByUserRef(dataConnect, listInvoicesByUserVars);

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

## ListExpensesByUser
You can execute the `ListExpensesByUser` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [sdk/index.d.ts](./index.d.ts):
```typescript
listExpensesByUser(vars: ListExpensesByUserVariables, options?: ExecuteQueryOptions): QueryPromise<ListExpensesByUserData, ListExpensesByUserVariables>;

interface ListExpensesByUserRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: ListExpensesByUserVariables): QueryRef<ListExpensesByUserData, ListExpensesByUserVariables>;
}
export const listExpensesByUserRef: ListExpensesByUserRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
listExpensesByUser(dc: DataConnect, vars: ListExpensesByUserVariables, options?: ExecuteQueryOptions): QueryPromise<ListExpensesByUserData, ListExpensesByUserVariables>;

interface ListExpensesByUserRef {
  ...
  (dc: DataConnect, vars: ListExpensesByUserVariables): QueryRef<ListExpensesByUserData, ListExpensesByUserVariables>;
}
export const listExpensesByUserRef: ListExpensesByUserRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the listExpensesByUserRef:
```typescript
const name = listExpensesByUserRef.operationName;
console.log(name);
```

### Variables
The `ListExpensesByUser` query requires an argument of type `ListExpensesByUserVariables`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface ListExpensesByUserVariables {
  uid: string;
}
```
### Return Type
Recall that executing the `ListExpensesByUser` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `ListExpensesByUserData`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface ListExpensesByUserData {
  expenses: ({
    id: UUIDString;
    amount: number;
    vat: number;
    totalAmount: number;
    date: TimestampString;
    description: string;
    supplierTaxId?: string | null;
    category?: string | null;
    createdAt: TimestampString;
  } & Expense_Key)[];
}
```
### Using `ListExpensesByUser`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, listExpensesByUser, ListExpensesByUserVariables } from '@taxai/dataconnect';

// The `ListExpensesByUser` query requires an argument of type `ListExpensesByUserVariables`:
const listExpensesByUserVars: ListExpensesByUserVariables = {
  uid: ..., 
};

// Call the `listExpensesByUser()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await listExpensesByUser(listExpensesByUserVars);
// Variables can be defined inline as well.
const { data } = await listExpensesByUser({ uid: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await listExpensesByUser(dataConnect, listExpensesByUserVars);

console.log(data.expenses);

// Or, you can use the `Promise` API.
listExpensesByUser(listExpensesByUserVars).then((response) => {
  const data = response.data;
  console.log(data.expenses);
});
```

### Using `ListExpensesByUser`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, listExpensesByUserRef, ListExpensesByUserVariables } from '@taxai/dataconnect';

// The `ListExpensesByUser` query requires an argument of type `ListExpensesByUserVariables`:
const listExpensesByUserVars: ListExpensesByUserVariables = {
  uid: ..., 
};

// Call the `listExpensesByUserRef()` function to get a reference to the query.
const ref = listExpensesByUserRef(listExpensesByUserVars);
// Variables can be defined inline as well.
const ref = listExpensesByUserRef({ uid: ..., });

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = listExpensesByUserRef(dataConnect, listExpensesByUserVars);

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

Below are examples of how to use the `taxai-connector` connector's generated functions to execute each mutation. You can also follow the examples from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#using-mutations).

## UpsertUserSettings
You can execute the `UpsertUserSettings` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [sdk/index.d.ts](./index.d.ts):
```typescript
upsertUserSettings(vars: UpsertUserSettingsVariables): MutationPromise<UpsertUserSettingsData, UpsertUserSettingsVariables>;

interface UpsertUserSettingsRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpsertUserSettingsVariables): MutationRef<UpsertUserSettingsData, UpsertUserSettingsVariables>;
}
export const upsertUserSettingsRef: UpsertUserSettingsRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
upsertUserSettings(dc: DataConnect, vars: UpsertUserSettingsVariables): MutationPromise<UpsertUserSettingsData, UpsertUserSettingsVariables>;

interface UpsertUserSettingsRef {
  ...
  (dc: DataConnect, vars: UpsertUserSettingsVariables): MutationRef<UpsertUserSettingsData, UpsertUserSettingsVariables>;
}
export const upsertUserSettingsRef: UpsertUserSettingsRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the upsertUserSettingsRef:
```typescript
const name = upsertUserSettingsRef.operationName;
console.log(name);
```

### Variables
The `UpsertUserSettings` mutation requires an argument of type `UpsertUserSettingsVariables`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface UpsertUserSettingsVariables {
  uid: string;
  googleRefreshToken?: string | null;
  googleAccessToken?: string | null;
  googleAuthorizedScopes?: string[] | null;
}
```
### Return Type
Recall that executing the `UpsertUserSettings` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `UpsertUserSettingsData`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface UpsertUserSettingsData {
  userSettings_upsert: UserSettings_Key;
}
```
### Using `UpsertUserSettings`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, upsertUserSettings, UpsertUserSettingsVariables } from '@taxai/dataconnect';

// The `UpsertUserSettings` mutation requires an argument of type `UpsertUserSettingsVariables`:
const upsertUserSettingsVars: UpsertUserSettingsVariables = {
  uid: ..., 
  googleRefreshToken: ..., // optional
  googleAccessToken: ..., // optional
  googleAuthorizedScopes: ..., // optional
};

// Call the `upsertUserSettings()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await upsertUserSettings(upsertUserSettingsVars);
// Variables can be defined inline as well.
const { data } = await upsertUserSettings({ uid: ..., googleRefreshToken: ..., googleAccessToken: ..., googleAuthorizedScopes: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await upsertUserSettings(dataConnect, upsertUserSettingsVars);

console.log(data.userSettings_upsert);

// Or, you can use the `Promise` API.
upsertUserSettings(upsertUserSettingsVars).then((response) => {
  const data = response.data;
  console.log(data.userSettings_upsert);
});
```

### Using `UpsertUserSettings`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, upsertUserSettingsRef, UpsertUserSettingsVariables } from '@taxai/dataconnect';

// The `UpsertUserSettings` mutation requires an argument of type `UpsertUserSettingsVariables`:
const upsertUserSettingsVars: UpsertUserSettingsVariables = {
  uid: ..., 
  googleRefreshToken: ..., // optional
  googleAccessToken: ..., // optional
  googleAuthorizedScopes: ..., // optional
};

// Call the `upsertUserSettingsRef()` function to get a reference to the mutation.
const ref = upsertUserSettingsRef(upsertUserSettingsVars);
// Variables can be defined inline as well.
const ref = upsertUserSettingsRef({ uid: ..., googleRefreshToken: ..., googleAccessToken: ..., googleAuthorizedScopes: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = upsertUserSettingsRef(dataConnect, upsertUserSettingsVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.userSettings_upsert);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.userSettings_upsert);
});
```

## UpsertUser
You can execute the `UpsertUser` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [sdk/index.d.ts](./index.d.ts):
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
The `UpsertUser` mutation requires an argument of type `UpsertUserVariables`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface UpsertUserVariables {
  uid: string;
  email: string;
  name?: string | null;
}
```
### Return Type
Recall that executing the `UpsertUser` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `UpsertUserData`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface UpsertUserData {
  user_upsert: User_Key;
}
```
### Using `UpsertUser`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, upsertUser, UpsertUserVariables } from '@taxai/dataconnect';

// The `UpsertUser` mutation requires an argument of type `UpsertUserVariables`:
const upsertUserVars: UpsertUserVariables = {
  uid: ..., 
  email: ..., 
  name: ..., // optional
};

// Call the `upsertUser()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await upsertUser(upsertUserVars);
// Variables can be defined inline as well.
const { data } = await upsertUser({ uid: ..., email: ..., name: ..., });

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
import { connectorConfig, upsertUserRef, UpsertUserVariables } from '@taxai/dataconnect';

// The `UpsertUser` mutation requires an argument of type `UpsertUserVariables`:
const upsertUserVars: UpsertUserVariables = {
  uid: ..., 
  email: ..., 
  name: ..., // optional
};

// Call the `upsertUserRef()` function to get a reference to the mutation.
const ref = upsertUserRef(upsertUserVars);
// Variables can be defined inline as well.
const ref = upsertUserRef({ uid: ..., email: ..., name: ..., });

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
You can execute the `CreateInvoice` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [sdk/index.d.ts](./index.d.ts):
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
The `CreateInvoice` mutation requires an argument of type `CreateInvoiceVariables`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface CreateInvoiceVariables {
  uid: string;
  amount: number;
  vat: number;
  totalAmount: number;
  date: TimestampString;
  senderName: string;
  senderEmail?: string | null;
  taxId?: string | null;
  category?: string | null;
  paymentStatus: string;
}
```
### Return Type
Recall that executing the `CreateInvoice` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `CreateInvoiceData`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface CreateInvoiceData {
  invoice_insert: Invoice_Key;
}
```
### Using `CreateInvoice`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, createInvoice, CreateInvoiceVariables } from '@taxai/dataconnect';

// The `CreateInvoice` mutation requires an argument of type `CreateInvoiceVariables`:
const createInvoiceVars: CreateInvoiceVariables = {
  uid: ..., 
  amount: ..., 
  vat: ..., 
  totalAmount: ..., 
  date: ..., 
  senderName: ..., 
  senderEmail: ..., // optional
  taxId: ..., // optional
  category: ..., // optional
  paymentStatus: ..., 
};

// Call the `createInvoice()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await createInvoice(createInvoiceVars);
// Variables can be defined inline as well.
const { data } = await createInvoice({ uid: ..., amount: ..., vat: ..., totalAmount: ..., date: ..., senderName: ..., senderEmail: ..., taxId: ..., category: ..., paymentStatus: ..., });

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
import { connectorConfig, createInvoiceRef, CreateInvoiceVariables } from '@taxai/dataconnect';

// The `CreateInvoice` mutation requires an argument of type `CreateInvoiceVariables`:
const createInvoiceVars: CreateInvoiceVariables = {
  uid: ..., 
  amount: ..., 
  vat: ..., 
  totalAmount: ..., 
  date: ..., 
  senderName: ..., 
  senderEmail: ..., // optional
  taxId: ..., // optional
  category: ..., // optional
  paymentStatus: ..., 
};

// Call the `createInvoiceRef()` function to get a reference to the mutation.
const ref = createInvoiceRef(createInvoiceVars);
// Variables can be defined inline as well.
const ref = createInvoiceRef({ uid: ..., amount: ..., vat: ..., totalAmount: ..., date: ..., senderName: ..., senderEmail: ..., taxId: ..., category: ..., paymentStatus: ..., });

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

## CreateExpense
You can execute the `CreateExpense` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [sdk/index.d.ts](./index.d.ts):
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
The `CreateExpense` mutation requires an argument of type `CreateExpenseVariables`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface CreateExpenseVariables {
  uid: string;
  amount: number;
  vat: number;
  totalAmount: number;
  date: TimestampString;
  description: string;
  supplierTaxId?: string | null;
  category?: string | null;
}
```
### Return Type
Recall that executing the `CreateExpense` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `CreateExpenseData`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface CreateExpenseData {
  expense_insert: Expense_Key;
}
```
### Using `CreateExpense`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, createExpense, CreateExpenseVariables } from '@taxai/dataconnect';

// The `CreateExpense` mutation requires an argument of type `CreateExpenseVariables`:
const createExpenseVars: CreateExpenseVariables = {
  uid: ..., 
  amount: ..., 
  vat: ..., 
  totalAmount: ..., 
  date: ..., 
  description: ..., 
  supplierTaxId: ..., // optional
  category: ..., // optional
};

// Call the `createExpense()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await createExpense(createExpenseVars);
// Variables can be defined inline as well.
const { data } = await createExpense({ uid: ..., amount: ..., vat: ..., totalAmount: ..., date: ..., description: ..., supplierTaxId: ..., category: ..., });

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
import { connectorConfig, createExpenseRef, CreateExpenseVariables } from '@taxai/dataconnect';

// The `CreateExpense` mutation requires an argument of type `CreateExpenseVariables`:
const createExpenseVars: CreateExpenseVariables = {
  uid: ..., 
  amount: ..., 
  vat: ..., 
  totalAmount: ..., 
  date: ..., 
  description: ..., 
  supplierTaxId: ..., // optional
  category: ..., // optional
};

// Call the `createExpenseRef()` function to get a reference to the mutation.
const ref = createExpenseRef(createExpenseVars);
// Variables can be defined inline as well.
const ref = createExpenseRef({ uid: ..., amount: ..., vat: ..., totalAmount: ..., date: ..., description: ..., supplierTaxId: ..., category: ..., });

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

## UpdateInvoice
You can execute the `UpdateInvoice` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [sdk/index.d.ts](./index.d.ts):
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
The `UpdateInvoice` mutation requires an argument of type `UpdateInvoiceVariables`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface UpdateInvoiceVariables {
  id: UUIDString;
  amount?: number | null;
  vat?: number | null;
  totalAmount?: number | null;
  date?: TimestampString | null;
  senderName?: string | null;
  senderEmail?: string | null;
  taxId?: string | null;
  category?: string | null;
  paymentStatus?: string | null;
}
```
### Return Type
Recall that executing the `UpdateInvoice` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `UpdateInvoiceData`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface UpdateInvoiceData {
  invoice_update?: Invoice_Key | null;
}
```
### Using `UpdateInvoice`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, updateInvoice, UpdateInvoiceVariables } from '@taxai/dataconnect';

// The `UpdateInvoice` mutation requires an argument of type `UpdateInvoiceVariables`:
const updateInvoiceVars: UpdateInvoiceVariables = {
  id: ..., 
  amount: ..., // optional
  vat: ..., // optional
  totalAmount: ..., // optional
  date: ..., // optional
  senderName: ..., // optional
  senderEmail: ..., // optional
  taxId: ..., // optional
  category: ..., // optional
  paymentStatus: ..., // optional
};

// Call the `updateInvoice()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await updateInvoice(updateInvoiceVars);
// Variables can be defined inline as well.
const { data } = await updateInvoice({ id: ..., amount: ..., vat: ..., totalAmount: ..., date: ..., senderName: ..., senderEmail: ..., taxId: ..., category: ..., paymentStatus: ..., });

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
import { connectorConfig, updateInvoiceRef, UpdateInvoiceVariables } from '@taxai/dataconnect';

// The `UpdateInvoice` mutation requires an argument of type `UpdateInvoiceVariables`:
const updateInvoiceVars: UpdateInvoiceVariables = {
  id: ..., 
  amount: ..., // optional
  vat: ..., // optional
  totalAmount: ..., // optional
  date: ..., // optional
  senderName: ..., // optional
  senderEmail: ..., // optional
  taxId: ..., // optional
  category: ..., // optional
  paymentStatus: ..., // optional
};

// Call the `updateInvoiceRef()` function to get a reference to the mutation.
const ref = updateInvoiceRef(updateInvoiceVars);
// Variables can be defined inline as well.
const ref = updateInvoiceRef({ id: ..., amount: ..., vat: ..., totalAmount: ..., date: ..., senderName: ..., senderEmail: ..., taxId: ..., category: ..., paymentStatus: ..., });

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

## UpdateExpense
You can execute the `UpdateExpense` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [sdk/index.d.ts](./index.d.ts):
```typescript
updateExpense(vars: UpdateExpenseVariables): MutationPromise<UpdateExpenseData, UpdateExpenseVariables>;

interface UpdateExpenseRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateExpenseVariables): MutationRef<UpdateExpenseData, UpdateExpenseVariables>;
}
export const updateExpenseRef: UpdateExpenseRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
updateExpense(dc: DataConnect, vars: UpdateExpenseVariables): MutationPromise<UpdateExpenseData, UpdateExpenseVariables>;

interface UpdateExpenseRef {
  ...
  (dc: DataConnect, vars: UpdateExpenseVariables): MutationRef<UpdateExpenseData, UpdateExpenseVariables>;
}
export const updateExpenseRef: UpdateExpenseRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the updateExpenseRef:
```typescript
const name = updateExpenseRef.operationName;
console.log(name);
```

### Variables
The `UpdateExpense` mutation requires an argument of type `UpdateExpenseVariables`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface UpdateExpenseVariables {
  id: UUIDString;
  amount?: number | null;
  vat?: number | null;
  totalAmount?: number | null;
  date?: TimestampString | null;
  description?: string | null;
  supplierTaxId?: string | null;
  category?: string | null;
}
```
### Return Type
Recall that executing the `UpdateExpense` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `UpdateExpenseData`, which is defined in [sdk/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface UpdateExpenseData {
  expense_update?: Expense_Key | null;
}
```
### Using `UpdateExpense`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, updateExpense, UpdateExpenseVariables } from '@taxai/dataconnect';

// The `UpdateExpense` mutation requires an argument of type `UpdateExpenseVariables`:
const updateExpenseVars: UpdateExpenseVariables = {
  id: ..., 
  amount: ..., // optional
  vat: ..., // optional
  totalAmount: ..., // optional
  date: ..., // optional
  description: ..., // optional
  supplierTaxId: ..., // optional
  category: ..., // optional
};

// Call the `updateExpense()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await updateExpense(updateExpenseVars);
// Variables can be defined inline as well.
const { data } = await updateExpense({ id: ..., amount: ..., vat: ..., totalAmount: ..., date: ..., description: ..., supplierTaxId: ..., category: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await updateExpense(dataConnect, updateExpenseVars);

console.log(data.expense_update);

// Or, you can use the `Promise` API.
updateExpense(updateExpenseVars).then((response) => {
  const data = response.data;
  console.log(data.expense_update);
});
```

### Using `UpdateExpense`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, updateExpenseRef, UpdateExpenseVariables } from '@taxai/dataconnect';

// The `UpdateExpense` mutation requires an argument of type `UpdateExpenseVariables`:
const updateExpenseVars: UpdateExpenseVariables = {
  id: ..., 
  amount: ..., // optional
  vat: ..., // optional
  totalAmount: ..., // optional
  date: ..., // optional
  description: ..., // optional
  supplierTaxId: ..., // optional
  category: ..., // optional
};

// Call the `updateExpenseRef()` function to get a reference to the mutation.
const ref = updateExpenseRef(updateExpenseVars);
// Variables can be defined inline as well.
const ref = updateExpenseRef({ id: ..., amount: ..., vat: ..., totalAmount: ..., date: ..., description: ..., supplierTaxId: ..., category: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = updateExpenseRef(dataConnect, updateExpenseVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.expense_update);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.expense_update);
});
```

