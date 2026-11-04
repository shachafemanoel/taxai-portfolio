import { ConnectorConfig, DataConnect, QueryRef, QueryPromise, ExecuteQueryOptions, MutationRef, MutationPromise } from 'firebase/data-connect';

export const connectorConfig: ConnectorConfig;

export type TimestampString = string;
export type UUIDString = string;
export type Int64String = string;
export type DateString = string;




export interface BankTransaction_Key {
  id: UUIDString;
  __typename?: 'BankTransaction_Key';
}

export interface CreateExpenseData {
  expense_insert: Expense_Key;
}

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

export interface CreateInvoiceData {
  invoice_insert: Invoice_Key;
}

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

export interface Expense_Key {
  id: UUIDString;
  __typename?: 'Expense_Key';
}

export interface ExtractionRule_Key {
  id: UUIDString;
  __typename?: 'ExtractionRule_Key';
}

export interface GetUserData {
  user?: {
    displayName: string;
    email?: string | null;
    googleDriveFolderId?: string | null;
    gmailRefreshToken?: string | null;
  };
}

export interface Invoice_Key {
  id: UUIDString;
  __typename?: 'Invoice_Key';
}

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

export interface ListExpensesVariables {
  periodStart?: DateString | null;
  periodEnd?: DateString | null;
}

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

export interface ListInvoicesVariables {
  periodStart?: DateString | null;
  periodEnd?: DateString | null;
}

export interface ScanJob_Key {
  id: UUIDString;
  __typename?: 'ScanJob_Key';
}

export interface UpdateInvoiceData {
  invoice_update?: Invoice_Key | null;
}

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

export interface UpsertUserData {
  user_upsert: User_Key;
}

export interface UpsertUserVariables {
  displayName: string;
  email?: string | null;
  googleDriveFolderId?: string | null;
  gmailRefreshToken?: string | null;
}

export interface User_Key {
  id: string;
  __typename?: 'User_Key';
}

interface GetUserRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<GetUserData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<GetUserData, undefined>;
  operationName: string;
}
export const getUserRef: GetUserRef;

export function getUser(options?: ExecuteQueryOptions): QueryPromise<GetUserData, undefined>;
export function getUser(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<GetUserData, undefined>;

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

interface ListInvoicesRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars?: ListInvoicesVariables): QueryRef<ListInvoicesData, ListInvoicesVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars?: ListInvoicesVariables): QueryRef<ListInvoicesData, ListInvoicesVariables>;
  operationName: string;
}
export const listInvoicesRef: ListInvoicesRef;

export function listInvoices(vars?: ListInvoicesVariables, options?: ExecuteQueryOptions): QueryPromise<ListInvoicesData, ListInvoicesVariables>;
export function listInvoices(dc: DataConnect, vars?: ListInvoicesVariables, options?: ExecuteQueryOptions): QueryPromise<ListInvoicesData, ListInvoicesVariables>;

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

interface ListExpensesRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars?: ListExpensesVariables): QueryRef<ListExpensesData, ListExpensesVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars?: ListExpensesVariables): QueryRef<ListExpensesData, ListExpensesVariables>;
  operationName: string;
}
export const listExpensesRef: ListExpensesRef;

export function listExpenses(vars?: ListExpensesVariables, options?: ExecuteQueryOptions): QueryPromise<ListExpensesData, ListExpensesVariables>;
export function listExpenses(dc: DataConnect, vars?: ListExpensesVariables, options?: ExecuteQueryOptions): QueryPromise<ListExpensesData, ListExpensesVariables>;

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

