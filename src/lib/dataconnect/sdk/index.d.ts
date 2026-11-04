import { ConnectorConfig, DataConnect, QueryRef, QueryPromise, ExecuteQueryOptions, MutationRef, MutationPromise } from 'firebase/data-connect';

export const connectorConfig: ConnectorConfig;

export type TimestampString = string;
export type UUIDString = string;
export type Int64String = string;
export type DateString = string;




export interface CreateExpenseData {
  expense_insert: Expense_Key;
}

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

export interface CreateInvoiceData {
  invoice_insert: Invoice_Key;
}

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

export interface Expense_Key {
  id: UUIDString;
  __typename?: 'Expense_Key';
}

export interface GetUserSettingsData {
  userSettings?: {
    googleRefreshToken?: string | null;
    googleAccessToken?: string | null;
    googleAuthorizedScopes?: string[] | null;
  };
}

export interface GetUserSettingsVariables {
  uid: string;
}

export interface Invoice_Key {
  id: UUIDString;
  __typename?: 'Invoice_Key';
}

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

export interface ListExpensesByUserVariables {
  uid: string;
}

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

export interface ListInvoicesByUserVariables {
  uid: string;
}

export interface UpdateExpenseData {
  expense_update?: Expense_Key | null;
}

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

export interface UpdateInvoiceData {
  invoice_update?: Invoice_Key | null;
}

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

export interface UpsertUserData {
  user_upsert: User_Key;
}

export interface UpsertUserSettingsData {
  userSettings_upsert: UserSettings_Key;
}

export interface UpsertUserSettingsVariables {
  uid: string;
  googleRefreshToken?: string | null;
  googleAccessToken?: string | null;
  googleAuthorizedScopes?: string[] | null;
}

export interface UpsertUserVariables {
  uid: string;
  email: string;
  name?: string | null;
}

export interface UserSettings_Key {
  userUid: string;
  __typename?: 'UserSettings_Key';
}

export interface User_Key {
  uid: string;
  __typename?: 'User_Key';
}

interface UpsertUserSettingsRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpsertUserSettingsVariables): MutationRef<UpsertUserSettingsData, UpsertUserSettingsVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpsertUserSettingsVariables): MutationRef<UpsertUserSettingsData, UpsertUserSettingsVariables>;
  operationName: string;
}
export const upsertUserSettingsRef: UpsertUserSettingsRef;

export function upsertUserSettings(vars: UpsertUserSettingsVariables): MutationPromise<UpsertUserSettingsData, UpsertUserSettingsVariables>;
export function upsertUserSettings(dc: DataConnect, vars: UpsertUserSettingsVariables): MutationPromise<UpsertUserSettingsData, UpsertUserSettingsVariables>;

interface UpsertUserRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpsertUserVariables): MutationRef<UpsertUserData, UpsertUserVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpsertUserVariables): MutationRef<UpsertUserData, UpsertUserVariables>;
  operationName: string;
}
export const upsertUserRef: UpsertUserRef;

export function upsertUser(vars: UpsertUserVariables): MutationPromise<UpsertUserData, UpsertUserVariables>;
export function upsertUser(dc: DataConnect, vars: UpsertUserVariables): MutationPromise<UpsertUserData, UpsertUserVariables>;

interface CreateInvoiceRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateInvoiceVariables): MutationRef<CreateInvoiceData, CreateInvoiceVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CreateInvoiceVariables): MutationRef<CreateInvoiceData, CreateInvoiceVariables>;
  operationName: string;
}
export const createInvoiceRef: CreateInvoiceRef;

export function createInvoice(vars: CreateInvoiceVariables): MutationPromise<CreateInvoiceData, CreateInvoiceVariables>;
export function createInvoice(dc: DataConnect, vars: CreateInvoiceVariables): MutationPromise<CreateInvoiceData, CreateInvoiceVariables>;

interface CreateExpenseRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateExpenseVariables): MutationRef<CreateExpenseData, CreateExpenseVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CreateExpenseVariables): MutationRef<CreateExpenseData, CreateExpenseVariables>;
  operationName: string;
}
export const createExpenseRef: CreateExpenseRef;

export function createExpense(vars: CreateExpenseVariables): MutationPromise<CreateExpenseData, CreateExpenseVariables>;
export function createExpense(dc: DataConnect, vars: CreateExpenseVariables): MutationPromise<CreateExpenseData, CreateExpenseVariables>;

interface UpdateInvoiceRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateInvoiceVariables): MutationRef<UpdateInvoiceData, UpdateInvoiceVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateInvoiceVariables): MutationRef<UpdateInvoiceData, UpdateInvoiceVariables>;
  operationName: string;
}
export const updateInvoiceRef: UpdateInvoiceRef;

export function updateInvoice(vars: UpdateInvoiceVariables): MutationPromise<UpdateInvoiceData, UpdateInvoiceVariables>;
export function updateInvoice(dc: DataConnect, vars: UpdateInvoiceVariables): MutationPromise<UpdateInvoiceData, UpdateInvoiceVariables>;

interface UpdateExpenseRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateExpenseVariables): MutationRef<UpdateExpenseData, UpdateExpenseVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateExpenseVariables): MutationRef<UpdateExpenseData, UpdateExpenseVariables>;
  operationName: string;
}
export const updateExpenseRef: UpdateExpenseRef;

export function updateExpense(vars: UpdateExpenseVariables): MutationPromise<UpdateExpenseData, UpdateExpenseVariables>;
export function updateExpense(dc: DataConnect, vars: UpdateExpenseVariables): MutationPromise<UpdateExpenseData, UpdateExpenseVariables>;

interface GetUserSettingsRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetUserSettingsVariables): QueryRef<GetUserSettingsData, GetUserSettingsVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: GetUserSettingsVariables): QueryRef<GetUserSettingsData, GetUserSettingsVariables>;
  operationName: string;
}
export const getUserSettingsRef: GetUserSettingsRef;

export function getUserSettings(vars: GetUserSettingsVariables, options?: ExecuteQueryOptions): QueryPromise<GetUserSettingsData, GetUserSettingsVariables>;
export function getUserSettings(dc: DataConnect, vars: GetUserSettingsVariables, options?: ExecuteQueryOptions): QueryPromise<GetUserSettingsData, GetUserSettingsVariables>;

interface ListInvoicesByUserRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ListInvoicesByUserVariables): QueryRef<ListInvoicesByUserData, ListInvoicesByUserVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ListInvoicesByUserVariables): QueryRef<ListInvoicesByUserData, ListInvoicesByUserVariables>;
  operationName: string;
}
export const listInvoicesByUserRef: ListInvoicesByUserRef;

export function listInvoicesByUser(vars: ListInvoicesByUserVariables, options?: ExecuteQueryOptions): QueryPromise<ListInvoicesByUserData, ListInvoicesByUserVariables>;
export function listInvoicesByUser(dc: DataConnect, vars: ListInvoicesByUserVariables, options?: ExecuteQueryOptions): QueryPromise<ListInvoicesByUserData, ListInvoicesByUserVariables>;

interface ListExpensesByUserRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ListExpensesByUserVariables): QueryRef<ListExpensesByUserData, ListExpensesByUserVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ListExpensesByUserVariables): QueryRef<ListExpensesByUserData, ListExpensesByUserVariables>;
  operationName: string;
}
export const listExpensesByUserRef: ListExpensesByUserRef;

export function listExpensesByUser(vars: ListExpensesByUserVariables, options?: ExecuteQueryOptions): QueryPromise<ListExpensesByUserData, ListExpensesByUserVariables>;
export function listExpensesByUser(dc: DataConnect, vars: ListExpensesByUserVariables, options?: ExecuteQueryOptions): QueryPromise<ListExpensesByUserData, ListExpensesByUserVariables>;

