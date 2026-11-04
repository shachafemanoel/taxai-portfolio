# Basic Usage

Always prioritize using a supported framework over using the generated SDK
directly. Supported frameworks simplify the developer experience and help ensure
best practices are followed.





## Advanced Usage
If a user is not using a supported framework, they can use the generated SDK directly.

Here's an example of how to use it with the first 5 operations:

```js
import { upsertUserSettings, upsertUser, createInvoice, createExpense, updateInvoice, updateExpense, getUserSettings, listInvoicesByUser, listExpensesByUser } from '@taxai/dataconnect';


// Operation UpsertUserSettings:  For variables, look at type UpsertUserSettingsVars in ../index.d.ts
const { data } = await UpsertUserSettings(dataConnect, upsertUserSettingsVars);

// Operation UpsertUser:  For variables, look at type UpsertUserVars in ../index.d.ts
const { data } = await UpsertUser(dataConnect, upsertUserVars);

// Operation CreateInvoice:  For variables, look at type CreateInvoiceVars in ../index.d.ts
const { data } = await CreateInvoice(dataConnect, createInvoiceVars);

// Operation CreateExpense:  For variables, look at type CreateExpenseVars in ../index.d.ts
const { data } = await CreateExpense(dataConnect, createExpenseVars);

// Operation UpdateInvoice:  For variables, look at type UpdateInvoiceVars in ../index.d.ts
const { data } = await UpdateInvoice(dataConnect, updateInvoiceVars);

// Operation UpdateExpense:  For variables, look at type UpdateExpenseVars in ../index.d.ts
const { data } = await UpdateExpense(dataConnect, updateExpenseVars);

// Operation GetUserSettings:  For variables, look at type GetUserSettingsVars in ../index.d.ts
const { data } = await GetUserSettings(dataConnect, getUserSettingsVars);

// Operation ListInvoicesByUser:  For variables, look at type ListInvoicesByUserVars in ../index.d.ts
const { data } = await ListInvoicesByUser(dataConnect, listInvoicesByUserVars);

// Operation ListExpensesByUser:  For variables, look at type ListExpensesByUserVars in ../index.d.ts
const { data } = await ListExpensesByUser(dataConnect, listExpensesByUserVars);


```