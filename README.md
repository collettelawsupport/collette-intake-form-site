# Collette Law Client Intake Form Website

This package is ready for Netlify. The public site stays static, and submissions go through Netlify Functions so the Power Automate HTTP trigger URL is never exposed in browser JavaScript.

## Files

- `public/index.html` - the existing intake form design, served as the homepage.
- `public/ClientIntakeForm_Blank_Download.docx` - blank Word form download.
- `public/collette-law-logo.png` - logo used by the page.
- `netlify/functions/online-submission.js` - secure online form submission endpoint.
- `netlify/functions/manual-upload.js` - secure manual upload endpoint.
- `submission-utils.js` - shared validation, file naming, and Power Automate forwarding logic.
- `ClientIntakeForm_Automation_Template.docx` - Word automation template with placeholders.
- `formFields.json` - online form field map.
- `power_automate_payload_samples.json` - examples of JSON sent to Power Automate.
- `netlify.toml` - Netlify publish directory, function bundling, and `/api/...` rewrites.
- `.env.example` - local environment variable reference.

## Netlify Setup

Use Git-based deploys or Netlify CLI for this project. A static-only drag-and-drop deploy of `public/` will publish the page, but it will not give you the backend submission flow because the Netlify Functions need to be built and deployed too.

Recommended Git deploy:

1. Push this folder to a GitHub, GitLab, or Bitbucket repository.
2. In Netlify, select **Add new project** and import the repository.
3. Netlify will read `netlify.toml`.
4. Confirm these settings if Netlify asks:
   - Build command: leave blank
   - Publish directory: `public`
   - Functions directory: `netlify/functions`
5. Add the environment variable `POWER_AUTOMATE_WEBHOOK_URL` in Netlify with Functions scope enabled.
6. Deploy the site.

After deploy, the browser will post to:

- `/api/online-submission`
- `/api/manual-upload`

Netlify rewrites those URLs to the serverless functions:

- `/.netlify/functions/online-submission`
- `/.netlify/functions/manual-upload`

## Connect A GoDaddy Domain

The safest setup is to keep DNS at GoDaddy and add the Netlify records there. This avoids accidentally breaking existing email records.

1. Deploy and test the site on the temporary Netlify URL first, such as `your-site-name.netlify.app`.
2. In Netlify, open the site and go to **Domain management**.
3. Select **Add domain**, then **Add a domain you already own**.
4. Enter the GoDaddy domain, such as `example.com`, and confirm. Netlify will add both `example.com` and `www.example.com`.
5. In GoDaddy, open **Domain Portfolio**, select the domain, then open **DNS**.
6. Add or edit these website records:

```text
Type: A
Name: @
Value: 75.2.60.5
TTL: 1 hour or default
```

```text
Type: CNAME
Name: www
Value: your-site-name.netlify.app
TTL: 1 hour or default
```

Replace `your-site-name.netlify.app` with the actual Netlify subdomain for the deployed site. Do not delete MX, SPF, DKIM, DMARC, or Microsoft/Google email records unless you intend to change email service too.

7. Back in Netlify, check **Domain management** until DNS verification passes.
8. Set the preferred primary domain. If GoDaddy remains your DNS provider, Netlify recommends using the `www` subdomain as the primary domain.
9. Wait for HTTPS to finish provisioning. DNS can update quickly, but global propagation can take up to 48 hours.

## Environment Variables

Set these in Netlify's environment variable UI, CLI, or API. Do not put the real webhook URL in `netlify.toml`; Netlify does not expose `netlify.toml` variables to Functions at runtime.

- `POWER_AUTOMATE_WEBHOOK_URL` - required only when you are ready to forward submissions to Power Automate. The online form can still generate and download the completed Word document without it.
- `MAX_UPLOAD_BYTES` - optional. Defaults to `15728640` bytes.
- `MAX_JSON_BODY_BYTES` - optional. Defaults to `31457280` bytes.
- `POWER_AUTOMATE_TIMEOUT_MS` - optional. Defaults to `20000`.
- `INCLUDE_TEMPLATE_BASE64` - optional. Usually leave this unset. Set to `true` only if you want the original automation template included in the online submission payload for troubleshooting.
- `FORGE_INTAKE_WEBHOOK_URL` - optional. Forge Ledger's intake endpoint: on staging `https://forge-ledger-staging.onrender.com/api/v1/crm/intake-submissions`, later `https://app.collette.law/api/v1/crm/intake-submissions`. When set, every online submission and manual upload is also sent there, with the same JSON as Power Automate, after the Power Automate step. Leave it unset and nothing is sent to Forge.
- `FORGE_INTAKE_WEBHOOK_SECRET` - required with `FORGE_INTAKE_WEBHOOK_URL`. Sent as `Authorization: Bearer <secret>`; it must match the secret set on Forge. Without it, nothing is sent to Forge.
- `FORGE_INTAKE_TIMEOUT_MS` - optional. Defaults to `5000`; a value that is not a positive number is ignored and the default used. It is the longest one send may take.
- `FORGE_INTAKE_BUDGET_MS` - optional. Defaults to `9000`: the time one whole submission may take inside the Netlify function limit. The Forge send gets only what is left of it after the Power Automate step, less half a second, so a submission Power Automate accepted is never lost to the time limit; with too little left the Forge send is skipped and the skip is logged. Raise it only if the site's function time limit is known to be higher.

Forge is a second destination, not a replacement: Power Automate keeps receiving every submission exactly as before. A failure to reach Forge (not configured, down, slow, or refusing the secret) is written to the function log, without the submission's content, and never fails the submission or changes the response the browser receives.

A redirect from the Forge address is never followed, and a failed send is logged by its error class and network code only, never with the address, the secret or anything from the submission.

Forge is tried only after the Power Automate step succeeds: if Power Automate refuses a submission, the browser is told and Forge is not sent it, so the two never disagree about what was accepted.

`npm test` runs the Forge destination's tests with Node's own test runner (no dependency). `npm run capture:forge` runs the two functions on fictional answers against a local server and writes the exact request each sends to Forge to `fixtures/` (gzipped JSON, signed with a test secret); Forge Ledger's integration test replays those files through its whole intake path.

## Local Setup

For a quick local test without typing commands, double-click:

```text
Start_Local_Site.command
```

It starts the local backend, opens `http://localhost:3000/`, and keeps the server running while that window stays open. The first run creates `.env` from `.env.example`; add `POWER_AUTOMATE_WEBHOOK_URL` there before testing real submissions.

For a command-line local test without Netlify CLI:

1. Copy `.env.example` to `.env`.
2. Set `POWER_AUTOMATE_WEBHOOK_URL`.
3. Run:

```bash
node server.js
```

4. Open `http://localhost:3000`.

The local server mirrors the Netlify endpoints and serves the same `public/index.html` page.

## Online Form Payload

Online submissions include all form fields, `caseTypes`, `children`, `childrenText`, `signatureMethod`, optional `typedSignature`, and `signature` as a PNG data URL. Drawn and typed signatures both use the same `signature` image field. The client driver's license last 3 and SSN last 3 are required unless the matching `clientNoDriversLicense` or `clientNoSsn` checkbox is selected. Each listed child includes `sex` (`Male` or `Female`), and that value is required when a child name or date of birth is provided.

The Netlify Function generates the completed Word document from `ClientIntakeForm_Automation_Template.docx`, returns it to the browser for automatic download, and forwards that same completed DOCX to Power Automate when `POWER_AUTOMATE_WEBHOOK_URL` is configured. The backend recomputes these output names:

- `generatedDocxFileName`
- `generatedPdfFileName`
- `clientNameForFile`
- `matterTypeForFile`

The Power Automate payload also includes:

```json
{
  "submissionType": "online_form",
  "clientAddress": "123 Main St",
  "clientCity": "Dallas",
  "clientState": "TX",
  "clientZip": "75001",
  "clientDlLast3": "123",
  "clientNoDriversLicense": false,
  "clientSsnLast3": "456",
  "clientNoSsn": false,
  "children": [
    {
      "name": "Jane Doe",
      "dateOfBirth": "04/10/2015",
      "sex": "Female"
    }
  ],
  "childrenText": "Child 1: Jane Doe - DOB: 04/10/2015 - Sex: Female",
  "completedFileName": "Jane_Client_Estate_Planning_Completed_Form.docx",
  "completedFileContentBase64": "...",
  "file": {
    "fileName": "Jane_Client_Estate_Planning_Completed_Form.docx",
    "contentType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "size": 12345,
    "contentBase64": "..."
  },
  "documentGeneration": {
    "action": "website_generated_docx",
    "templateFileName": "ClientIntakeForm_Automation_Template.docx",
    "outputDocxFileName": "Jane_Client_Estate_Planning_Completed_Form.docx",
    "outputPdfFileName": "Jane_Client_Estate_Planning_Completed_Form.pdf",
    "templateData": {}
  }
}
```

In Power Automate, create a file from `base64ToBinary(triggerBody()?['file']?['contentBase64'])` and use `triggerBody()?['file']?['fileName']` as the destination name. Power Automate does not need to populate the Word template.

## Manual Upload Payload

Manual upload asks for client name and matter type before accepting a drag-and-drop `.docx` or `.pdf`. The backend validates the file extension and file signature, then forwards:

```json
{
  "submissionType": "manual_upload",
  "clientName": "Jane Client",
  "matterType": "Estate Planning",
  "normalizedUploadedFileName": "Jane_Client_Estate_Planning_Completed_Form.pdf",
  "file": {
    "fileName": "Jane_Client_Estate_Planning_Completed_Form.pdf",
    "originalFileName": "finished-intake.pdf",
    "contentType": "application/pdf",
    "size": 12345,
    "contentBase64": "..."
  }
}
```

In Power Automate, create a file from `base64ToBinary(triggerBody()?['file']?['contentBase64'])` and use `triggerBody()?['file']?['fileName']` as the destination name.

## Power Automate Flow

Create one flow with an HTTP trigger. Both online submissions and manual uploads now include a ready-to-save file object.

1. Trigger: `When an HTTP request is received`.
2. Optional Compose: `triggerBody()?['file']?['fileName']`.
3. Create file in SharePoint or OneDrive:
   - File name: `triggerBody()?['file']?['fileName']`
   - File content: `base64ToBinary(triggerBody()?['file']?['contentBase64'])`
4. Get file content, if your email step needs it as an attachment.
5. Send email from the shared mailbox, attaching the created file.

If you want different folders for online vs. manual submissions, add a condition on `triggerBody()?['submissionType']`.
