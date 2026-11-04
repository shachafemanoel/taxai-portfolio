import { ConnectorConfig, DataConnect, OperationOptions, ExecuteOperationResponse } from 'firebase-admin/data-connect';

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
  isDeleted?: boolean | null;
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
  isDeleted?: boolean | null;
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
  isDeleted?: boolean | null;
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

/** Generated Node Admin SDK operation action function for the 'GetUser' Query. Allow users to execute without passing in DataConnect. */
export function getUser(dc: DataConnect, options?: OperationOptions): Promise<ExecuteOperationResponse<GetUserData>>;
/** Generated Node Admin SDK operation action function for the 'GetUser' Query. Allow users to pass in custom DataConnect instances. */
export function getUser(options?: OperationOptions): Promise<ExecuteOperationResponse<GetUserData>>;

/** Generated Node Admin SDK operation action function for the 'UpsertUser' Mutation. Allow users to execute without passing in DataConnect. */
export function upsertUser(dc: DataConnect, vars: UpsertUserVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<UpsertUserData>>;
/** Generated Node Admin SDK operation action function for the 'UpsertUser' Mutation. Allow users to pass in custom DataConnect instances. */
export function upsertUser(vars: UpsertUserVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<UpsertUserData>>;

/** Generated Node Admin SDK operation action function for the 'ListInvoices' Query. Allow users to execute without passing in DataConnect. */
export function listInvoices(dc: DataConnect, vars?: ListInvoicesVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<ListInvoicesData>>;
/** Generated Node Admin SDK operation action function for the 'ListInvoices' Query. Allow users to pass in custom DataConnect instances. */
export function listInvoices(vars?: ListInvoicesVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<ListInvoicesData>>;

/** Generated Node Admin SDK operation action function for the 'CreateInvoice' Mutation. Allow users to execute without passing in DataConnect. */
export function createInvoice(dc: DataConnect, vars: CreateInvoiceVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<CreateInvoiceData>>;
/** Generated Node Admin SDK operation action function for the 'CreateInvoice' Mutation. Allow users to pass in custom DataConnect instances. */
export function createInvoice(vars: CreateInvoiceVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<CreateInvoiceData>>;

/** Generated Node Admin SDK operation action function for the 'UpdateInvoice' Mutation. Allow users to execute without passing in DataConnect. */
export function updateInvoice(dc: DataConnect, vars: UpdateInvoiceVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<UpdateInvoiceData>>;
/** Generated Node Admin SDK operation action function for the 'UpdateInvoice' Mutation. Allow users to pass in custom DataConnect instances. */
export function updateInvoice(vars: UpdateInvoiceVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<UpdateInvoiceData>>;

/** Generated Node Admin SDK operation action function for the 'ListExpenses' Query. Allow users to execute without passing in DataConnect. */
export function listExpenses(dc: DataConnect, vars?: ListExpensesVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<ListExpensesData>>;
/** Generated Node Admin SDK operation action function for the 'ListExpenses' Query. Allow users to pass in custom DataConnect instances. */
export function listExpenses(vars?: ListExpensesVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<ListExpensesData>>;

/** Generated Node Admin SDK operation action function for the 'CreateExpense' Mutation. Allow users to execute without passing in DataConnect. */
export function createExpense(dc: DataConnect, vars: CreateExpenseVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<CreateExpenseData>>;
/** Generated Node Admin SDK operation action function for the 'CreateExpense' Mutation. Allow users to pass in custom DataConnect instances. */
export function createExpense(vars: CreateExpenseVariables, options?: OperationOptions): Promise<ExecuteOperationResponse<CreateExpenseData>>;

