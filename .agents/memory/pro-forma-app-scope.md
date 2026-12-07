---
name: Pro Forma app scope
description: Standalone invoice app boundary and authoritative inputs specified by user
---
The Pro Forma Service Invoice must be a standalone app using the Production Priority Board Design System saved template; do not change the existing Field Service Calendar. Use crm.proposalheader and crm.proposalline, with user-entered CRM Service Order Number and Sales Tax percentage, review before PDF generation and local download. User-initiated emailing of the reviewed PDF is also in scope; automated Finance notification is not.

**Why:** The user explicitly replaced the earlier calendar-integrated invoicing proposal with this standalone, document-generation scope.

**How to apply:** Follow the attached Word invoice specification and sample PDFs for document layout, but use the entered tax percentage rather than an automatic regional rate. Verify current proposal views rather than treating the older scheduling catalog as exhaustive.

Use the service order number as the pro forma reference, without allocating a separate invoice number. Freight is an editable amount in the app alongside tax, not inferred from CRM. Both inputs default to zero; this is an explicit form default, not permission to silently replace missing submitted values with zero.

**Why:** The user resolved both billing rules on 2026-10-06, then explicitly requested zero defaults for tax and freight.

**How to apply:** Include entered freight and tax in the reviewed total and PDF; changing either invalidates the previous reviewed document.

Sales tax is entered as a percentage and applies to the net amount of each invoice line and to entered freight. Round each line’s tax and freight tax separately to two decimal places, then sum them for Sales Tax; do not treat the entered value as a fixed tax amount.

**Why:** On 2026-10-07 the user specified per-line percentage calculations, then clarified that freight must also be taxed at the same rate and added to Sales Tax.

**How to apply:** Keep preview and generated invoice totals consistent; retain zero tax when the user enters 0. Show freight in the tax breakdown using the same columns as invoice lines.

Customer tax numbers are optional user-entered document data, not CRM updates. Print them as “Tax #:” below the Invoice to address. Keep Date, TO Ref, PO, and Pro forma ref on one baseline when they fit, with a divider below the reference block and above the billing/delivery addresses. PDF typography must remain Arial at 9 pt, except the “Pro forma invoice” title at 14 pt; unusually long references may wrap instead of reducing the font size.

**Why:** The user originally requested compact, one-line references, then explicitly specified fixed Arial sizes for the whole PDF. Preserving 9 pt takes priority over shrinking long reference text to fit.

**How to apply:** Preserve entered identifiers as text, including leading zeroes; omit the tax row when blank and invalidate the reviewed PDF whenever the entered number changes.

On multi-page invoices, repeat only the company/remittance/contact header, logo, invoice title, page number, and reference block. Billing/delivery addresses, customer contacts, and the customer's tax number belong only on page 1. Continuation line tables should start directly below the reference divider.

**Why:** The user supplied an edited invoice and a cropped header on 2026-10-07, requesting compact continuation pages rather than repeated address blocks.

**How to apply:** Follow the edited first-page layout with inline address labels, compact spacing before lines, and page numbering beside the invoice title. Apply the continuation rule to totals-only pages too.

Billing contact details contain account phone/email and the optional customer Tax #, with no billing Contact name. Delivery contact details contain the contact name, contact phone, and contact email.

**Why:** On 2026-10-07 the user distinguished account-level billing details from delivery contact details and explicitly removed the billing contact name.

**How to apply:** Use account fields for billing phone/email and contact fields for delivery. Keep these details under their respective addresses on page 1 only. Bold contact/reference labels and right-align bold total labels with a consistent currency column.

The user-provided Production Priority Board Design System export is the authoritative design source for this app.

**Why:** The named saved-template lookup was unavailable, and the user supplied its ZIP export instead. This was not permission to substitute an unrelated design.

**How to apply:** Preserve that supplied system when extending this app.

Users may call the numeric CRM work-order identifier a “Service Order Number,” while the proposal source calls the linked prefixed identifier the service order number.

**Why:** A user entered a numeric work-order number in the service-order lookup and expected to find the corresponding proposal.

**How to apply:** Accept either exact identifier for lookup, distinguish them clearly in the UI, and retain the resolved service-order identifier for the pro forma reference.

The user confirmed Pro Forma Service Invoice has been added as its own application in Admin Console. Use app-specific access and roles while reusing the existing Field Service Calendar Microsoft Entra registration and shared callback. Do not create a separate Entra registration for invoices.

**Why:** The user explicitly requested separate Admin Console registration and equivalent sign-in/sign-out and role assignment for the invoice app, then selected reuse of the existing Entra registration. Calendar access must not implicitly grant invoice access.

**How to apply:** Keep Microsoft identity/SSO reusable, but authorize the two applications independently. Preserve the invoice app's document-only, no-CRM-write-back scope when defining read/write permissions.

Admin Console generates a separate API key for every registered application. Invoice authorization must use its own key, not Calendar's existing key.

**Why:** The user confirmed that Admin Console keys are issued per application; sharing Microsoft's registration does not imply sharing the Admin Console credential.

**How to apply:** Leave Calendar's existing credential untouched and configure a distinct backend secret for invoice access checks. Never fall back to Calendar's key if the invoice key is missing.

Revalidate invoice authorization on each protected invoice request rather than caching grants for the lifetime of the shared Microsoft session.

**Why:** Sessions can remain active for weeks; a long-lived grant would keep invoice access or editing privileges after an administrator revokes or downgrades them. Fail closed when Admin Console cannot be checked.

**How to apply:** Preserve independent Calendar permissions when checking invoice access. The shared Microsoft session is an identity, not a cross-application grant.

An Invoiced System Status is a warning, not a prohibition on preparing another pro forma. Ask for explicit confirmation before showing the proposal.

**Why:** The user requested notification and a choice to continue for already-invoiced service orders, rather than blocking them outright.

**How to apply:** Apply the confirmation to both viewer and editor lookups. Cancel leaves the proposal undisplayed; Continue follows the user's existing role permissions. Do not change invoice calculations or PDF content.

Emailing invoices sends the reviewed PDF as an automatic attachment from the signed-in user's Microsoft 365 mailbox. The From address is derived from the authenticated identity, not supplied by the browser. Sending follows the existing editor-only PDF preparation permission.

**Why:** The user requested direct in-app emailing with the signed-in user's email as the default From address. The existing mail-enabled Microsoft registration can send as mailboxes, so accepting an arbitrary From address would grant more authority than this request.

**How to apply:** Reuse the existing mail-enabled registration without expanding the shared sign-in scopes. Revalidate invoice editor access on sending, preserve the reviewed document, and save a Sent Items copy. On an uncertain network outcome, ask the user to check Sent Items; never automatically resend or claim delivery merely because Microsoft accepted the message.
