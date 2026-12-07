# ASM Books

Inventory, billing and accounting for an automobile spare-parts business, in the style of Zoho Books.

## Features

**Sales**
- GST invoices (CGST/SGST or IGST) with printable layouts, plus quotes, sales orders and delivery challans
- Payments received, credit notes, recurring invoices, reminders and invoice sharing
- Customers with GSTIN validation, groups, credit limits and balances

**Purchases**
- Vendors, purchase orders, bills, purchase returns and payments made

**Inventory**
- Product catalogue with search, HSN codes and purchase-price history
- FIFO stock costing, so profit uses what each piece really cost
- Stock checks, inventory adjustments and fast- and slow-moving stock
- Price lists with markup, markdown, discounts and rounding rules

**Money**
- Banking, expenses, and profit share with withdrawals
- e-Way bills

**Reports (13)**
- Profit and loss, balance sheet, cash flow, GST, sales, sales by customer, sales by item, AR aging,
  customer balances, vendor balances, expenses by category, low stock and slow stock

**AI scanning**
- Gemini reads photos and PDFs of vendor bills, receipts, supplier rate lists and bank statements and turns them
  into entries to review
- Scanned papers are kept and attached to the entries they filled

**Safety**
- Owner and staff roles
- Invoices are never deleted, only cancelled, so GST numbering has no gaps
- Nightly database backups: dumped, checked, encrypted and uploaded to Google Drive

## Testing

- 440+ Vitest tests
- CI runs lint, type checks, tests and a production build on every push to `main` and every pull
  request, plus a gitleaks secret scan of the full history

## Tech stack

- [Next.js](https://nextjs.org) (App Router) and TypeScript
- [Neon](https://neon.tech) serverless PostgreSQL
- [Tailwind CSS](https://tailwindcss.com) and [shadcn/ui](https://ui.shadcn.com)
- Deployed on [Vercel](https://vercel.com)

## Getting started

Requirements: Node.js 24+ and pnpm.

```bash
pnpm install
cp .env.example .env.local   # then fill in real values
pnpm dev
```

Open http://localhost:3000.

## Security

- Secrets live only in `.env.local` (local) and Vercel environment variables (production).
- Business data (price lists, customer files, database exports) is never committed.
- A pre-commit hook (`scripts/check-staged.mjs`) blocks sensitive files and credential
  patterns, and CI runs a secret scan on every push.

## License

Copyright © 2026 Abul Hassan. All rights reserved.
