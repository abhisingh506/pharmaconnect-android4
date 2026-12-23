import { Component, signal } from '@angular/core';

const URL = 'https://pharmaconnect.appslin.com/api/v1/partner';
const BODY = `{
  "requestId": "OS-20261223-000123",
  "to": { "phone": "+919999900003", "name": "Sunil Gupta" },
  "asOn": "2026-12-23",
  "amountDue": 48767.57,
  "ledgerBalance": 47762.57,
  "billCount": 6,
  "bills": [
    { "number": "DN00003", "dueDate": "2026-11-20", "amount": 8200.50 }
  ],
  "previewUrl": "https://me9.in/r-oN86K",
  "fields": { "walletId": "658", "partyCode": "Qk5TWQ==" }
}`;
const CODE: Record<string, string> = {
  cURL: `curl -X POST ${URL}/reminders \\
  -H "Authorization: Bearer pc_live_YOUR_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d @reminder.json`,
  'C#': `using System.Net.Http.Headers;
using System.Net.Http.Json;

var http = new HttpClient();
http.DefaultRequestHeaders.Authorization =
    new AuthenticationHeaderValue("Bearer", "pc_live_YOUR_TOKEN");

var reminder = new {
    requestId = "OS-20261223-000123",
    to = new { phone = "+919999900003", name = "Sunil Gupta" },
    asOn = "2026-12-23",
    amountDue = 48767.57m,
    ledgerBalance = 47762.57m,
    billCount = 6,
    bills = new[] { new { number = "DN00003", dueDate = "2026-11-20", amount = 8200.50m } },
    pdf = new {
        fileName = "Outstanding_23_12_2026.pdf",
        base64 = Convert.ToBase64String(File.ReadAllBytes("outstanding.pdf"))
    }
};
var res = await http.PostAsJsonAsync("${URL}/reminders", reminder);
Console.WriteLine((int)res.StatusCode + " " + await res.Content.ReadAsStringAsync());`,
  PHP: `<?php
$reminder = [
  'requestId' => 'OS-20261223-000123',
  'to' => ['phone' => '+919999900003', 'name' => 'Sunil Gupta'],
  'asOn' => '2026-12-23',
  'amountDue' => 48767.57,
  'ledgerBalance' => 47762.57,
  'billCount' => 6,
  'bills' => [['number' => 'DN00003', 'dueDate' => '2026-11-20', 'amount' => 8200.50]],
  'pdf' => ['fileName' => 'Outstanding_23_12_2026.pdf',
            'base64' => base64_encode(file_get_contents('outstanding.pdf'))],
];
$res = file_get_contents('${URL}/reminders', false, stream_context_create(['http' => [
  'method' => 'POST',
  'header' => "Authorization: Bearer pc_live_YOUR_TOKEN\\r\\nContent-Type: application/json",
  'content' => json_encode($reminder),
  'ignore_errors' => true,
]]));
echo $res;`,
  Python: `import base64, json, urllib.error, urllib.request

reminder = {
    "requestId": "OS-20261223-000123",
    "to": {"phone": "+919999900003", "name": "Sunil Gupta"},
    "asOn": "2026-12-23",
    "amountDue": 48767.57,
    "ledgerBalance": 47762.57,
    "billCount": 6,
    "bills": [{"number": "DN00003", "dueDate": "2026-11-20", "amount": 8200.50}],
    "pdf": {"fileName": "Outstanding_23_12_2026.pdf",
            "base64": base64.b64encode(open("outstanding.pdf", "rb").read()).decode()},
}
req = urllib.request.Request("${URL}/reminders", json.dumps(reminder).encode(),
    {"Authorization": "Bearer pc_live_YOUR_TOKEN", "Content-Type": "application/json"})
try:
    res = urllib.request.urlopen(req)
except urllib.error.HTTPError as e:
    res = e
print(res.status, res.read().decode())`,
};

/** Public page for ERP companies. Every field and limit here must match PartnerReminders.cs. */
@Component({
  selector: 'pc-developers',
  standalone: true,
  template: `
    <main class="dev-page">
      <header class="dev-head"><a href="/" class="dev-brand"><span class="logo-mark" aria-hidden="true"></span>PharmaConnect</a><a href="/partner-api.json" download>OpenAPI file</a></header>
      <h1>Send payment reminders from your ERP</h1>
      <p class="dev-lead">One HTTPS call puts a distributor's outstanding reminder, with its PDF, into the chemist's PharmaConnect chat. The chemist can open the PDF, ask a question or pay from there.</p>

      <h2>1. Get a token</h2>
      <p>The distributor signs in to PharmaConnect, opens <strong>API access</strong> and makes a token for your ERP. Each distributor has their own token. Send it with every call:</p>
      <pre class="dev-code">Authorization: Bearer pc_live_YOUR_TOKEN</pre>
      <p>The word <code>Bearer</code> and a space must come before the token.</p>
      <p>To test a token, call <code>GET {{ url }}/me</code>. It returns the distributor's name.</p>

      <h2>2. Send a reminder</h2>
      <p><code>POST {{ url }}/reminders</code></p>
      <pre class="dev-code">{{ body }}</pre>
      <p>To attach the outstanding PDF, add <code>"pdf": &#123; "fileName": "Outstanding.pdf", "base64": "…" &#125;</code> with the whole file as base64. The code below does this.</p>
      <div class="table-wrap"><table class="data dev-fields">
        <thead><tr><th>Field</th><th>Needed</th><th>What to send</th></tr></thead>
        <tbody>@for (f of fields; track f[0]) { <tr><td><code>{{ f[0] }}</code></td><td>{{ f[1] }}</td><td>{{ f[2] }}</td></tr> }</tbody>
      </table></div>

      <h3>Ready code</h3>
      <div class="dev-tabs" role="tablist">@for (l of langs; track l) { <button type="button" role="tab" class="chip" [class.on]="lang() === l" [attr.aria-selected]="lang() === l" (click)="lang.set(l)">{{ l }}</button> }
        <button type="button" class="link" (click)="copy()">{{ copied() ? 'Copied' : 'Copy' }}</button></div>
      <pre class="dev-code">{{ code[lang()] }}</pre>

      <h3>Answer</h3>
      <pre class="dev-code">{{ answer }}</pre>
      <p>A new reminder answers 201. If the connection drops, send the same request again with the same <code>requestId</code>: you get 200 with <code>"duplicate": true</code>, and the chemist is not messaged twice.</p>

      <h2>3. See if it was read</h2>
      <p><code>GET {{ url }}/reminders/&#123;id&#125;</code> returns the same answer with <code>status</code> as <code>sent</code>, <code>delivered</code> or <code>read</code>.</p>

      <h2>Errors</h2>
      <p>Every error has a <code>code</code> for your program and a <code>detail</code> you can show to the user.</p>
      <div class="table-wrap"><table class="data dev-fields">
        <thead><tr><th>HTTP</th><th>code</th><th>What to do</th></tr></thead>
        <tbody>@for (e of errors; track e[1]) { <tr><td>{{ e[0] }}</td><td><code>{{ e[1] }}</code></td><td>{{ e[2] }}</td></tr> }</tbody>
      </table></div>

      <h2>Rules</h2>
      <ul class="dev-rules">
        <li>A reminder reaches only a store that is already connected to this distributor on PharmaConnect.</li>
        <li>Up to 120 requests a minute for each token.</li>
        <li>The distributor's name comes from the token. It can't be changed in the request.</li>
        <li>Call from your server or desktop program. Never put the token in a web page.</li>
      </ul>
    </main>
  `,
})
export class DevelopersComponent {
  protected readonly url = URL;
  protected readonly body = BODY;
  protected readonly code = CODE;
  protected readonly langs = Object.keys(CODE);
  protected readonly lang = signal('cURL');
  protected readonly copied = signal(false);
  protected readonly answer = `{
  "id": "0193f0a2-5b7c-7c1e-9d3a-2f6b8e4c1a90",
  "requestId": "OS-20261223-000123",
  "status": "sent",
  "duplicate": false,
  "to": "Gupta Medical Store",
  "sentAt": "2026-12-23T07:09:00+00:00"
}`;
  protected readonly fields = [
    ['requestId', 'Yes', 'Your own number for this reminder, up to 80 characters. New for each reminder, the same when you retry.'],
    ['to.phone', 'Yes', "The chemist's mobile number, registered on PharmaConnect."],
    ['amountDue', 'Yes', 'Amount due now, in rupees. Plain number, no commas.'],
    ['to.name', 'No', 'Name after "Dear". If empty, the name on PharmaConnect is used.'],
    ['to.gstin', 'No', 'Only when one number belongs to several connected stores.'],
    ['asOn', 'No', 'Date of the figures, as 2026-12-23. Today if empty; up to 31 days old.'],
    ['ledgerBalance', 'No', "The chemist's full ledger balance."],
    ['bills', 'No', 'Due bills: number, dueDate and amount. Up to 500.'],
    ['billCount', 'No', 'Number of due bills, if you send only some of them.'],
    ['note', 'No', 'One line from the distributor, up to 300 characters.'],
    ['previewUrl', 'No', 'Link to the details online, such as https://me9.in/r-oN86K. Only websites PharmaConnect has allowed.'],
    ['fields', 'No', "Your own values for the message and its button. For Marg's Query Now button: walletId and partyCode."],
    ['queryUrl', 'No', 'The full link for the button, if you prefer to send it whole.'],
    ['pdf', 'No', 'fileName and base64 of the outstanding PDF, up to 5 MB.'],
  ];
  protected readonly errors = [
    ['400', 'invalid_field', 'A value is missing or wrong. detail names the field.'],
    ['400', 'invalid_json', 'The JSON is broken, or a date or number is written wrongly.'],
    ['401', 'invalid_token', 'The token is wrong or was deleted. Ask the distributor for a new one.'],
    ['403', 'chat_blocked', 'The chemist is not accepting messages from this distributor.'],
    ['403', 'token_owner_left', 'The person who made the token left the business. Make a new token.'],
    ['404', 'customer_not_connected', 'No connected store has this number. detail has the link the chemist opens to connect.'],
    ['409', 'several_stores', 'One number, several stores. Add to.gstin.'],
    ['409', 'request_id_reused', 'This requestId was used for a different reminder. Use a new one.'],
    ['409', 'in_progress', 'The same request is being sent right now. Try again in 5 seconds.'],
    ['413', 'too_large', 'The request is over 8 MB. Send a smaller PDF.'],
    ['429', 'rate_limited', 'Too many requests. Wait one minute.'],
  ];
  protected copy(): void {
    navigator.clipboard?.writeText(this.code[this.lang()]).then(() => { this.copied.set(true); setTimeout(() => this.copied.set(false), 2000); }, () => {});
  }
}
