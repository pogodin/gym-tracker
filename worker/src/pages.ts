// The two public pages Google Play asks for (AC-11): the privacy policy and how to delete an account without the app.
// What they promise is checked against the code by hand: change them together with what the app sends or keeps.
const UPDATED = 'December 31, 2026';

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const mail = (email: string) => `<a href="mailto:${escape(email)}">${escape(email)}</a>`;

const page = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>
:root{color-scheme:light dark}
body{font:16px/1.55 system-ui,sans-serif;max-width:44rem;margin:0 auto;padding:1.5rem 1rem 3rem}
h1{font-size:1.6rem;line-height:1.25}h2{font-size:1.15rem;margin-top:2rem}
dt{font-weight:600;margin-top:.9rem}dd{margin:0}a{color:#2563eb}
@media(prefers-color-scheme:dark){a{color:#93c5fd}}
</style></head><body>
${body}
</body></html>`;

export const privacyPage = (email: string) => page('Gym Tracker privacy policy', `<h1>Gym Tracker privacy policy</h1>
<p>Last updated: ${UPDATED}</p>
<p>Gym Tracker is a workout log made by Dim Forge. This policy says what the app stores, what leaves your phone, and how to delete it. We do not sell data, and the app has no ads and no advertising trackers.</p>

<h2>What stays on your phone</h2>
<p>Your workouts, programs, exercises and settings are saved on your phone. You can use the app without an account. In that case your workouts are not sent to our server. If backup is turned on in your Android settings, Android may keep a copy of the app's data in your own Google account.</p>

<h2>What leaves your phone</h2>
<dl>
<dt>A random user ID, IP address and basic device information</dt><dd>When the app first starts, to give each copy of the app its own login and prevent abuse.</dd>
<dt>Your email address, and the name on your Google account if you use Google</dt><dd>When you create an account or sign in, to sign you in.</dd>
<dt>Your workouts, programs, exercises, notes, settings and screen layout</dt><dd>When you are signed in, to back them up and show them on your other devices.</dd>
<dt>What you type to the assistant, the screen you are on, your screen layout, app version and time zone</dt><dd>When you send the assistant a request, to change the interface as you asked. Your workout history is not sent.</dd>
<dt>Names of exercises that the app does not know</dt><dd>After you add such an exercise, to find which muscles it trains.</dd>
<dt>Crash and error reports: the error, the place in the code, phone model, Android version, app version and a random installation ID</dt><dd>When the app fails, to find and fix the problem. Reports are not linked to your account.</dd>
</dl>
<p>Everything is sent over an encrypted connection.</p>

<h2>Requests the assistant cannot do</h2>
<p>If the assistant cannot do what you ask, your request is saved in our private list of planned work on GitHub, so that we can build it. The entry has your words, the screen name, the app version and a code made from your user ID. It does not have your name or email. Please do not type personal information to the assistant.</p>

<h2>Companies that process data for us</h2>
<ul>
<li><strong>Google Firebase</strong>: sign-in and crash reports.</li>
<li><strong>Cloudflare</strong>: our server, database and backup copies.</li>
<li><strong>Anthropic</strong>: the AI model behind the assistant and the exercise muscles. It receives the request or the exercise name, not your name or email.</li>
<li><strong>GitHub</strong>: the private list described above.</li>
</ul>
<p>These companies may process data outside your country, including in the United States. We may also disclose data if the law requires it.</p>

<h2>How long data is kept</h2>
<ul>
<li>Account data: until you delete it or your account.</li>
<li>Backup copies of our server: 30 days.</li>
<li>Crash reports: Google starts removing them after 90 days.</li>
<li>Sign-in data: Google removes it from its systems within 180 days after the account is deleted. IP addresses are kept for a few weeks.</li>
<li>Names of unknown exercises: kept without a link to you, so that the answer can be reused.</li>
<li>Requests in our private list on GitHub: until we remove them. Write to us and we will remove yours.</li>
</ul>

<h2>Your choices</h2>
<ul>
<li><strong>Export</strong> all your data to a file: Profile, Export or import data.</li>
<li><strong>Delete your account and data</strong>: Profile, your account, Delete account, or <a href="/delete-account">without the app</a>.</li>
<li><strong>Ask us</strong> for a copy, a correction or deletion by email.</li>
</ul>

<h2>Children</h2>
<p>The app is for adults. It is not meant for children, and we do not knowingly collect their data.</p>

<h2>Changes and contact</h2>
<p>If this policy changes, we will update this page and its date. Questions and requests: ${mail(email)}.</p>`);

export const deleteAccountPage = (email: string) => page('Delete your Gym Tracker account', `<h1>Delete your Gym Tracker account</h1>
<p>Gym Tracker is made by Dim Forge.</p>
<h2>In the app</h2>
<p>Open Profile, tap your account, then Delete account, and confirm.</p>
<h2>Without the app</h2>
<p>Write to ${mail(email)} from the address you sign in with, with the subject “Delete my Gym Tracker account”. We will delete the account within 30 days and reply when it is done.</p>
<h2>What is deleted</h2>
<p>Your login, workouts, programs, exercises, settings, layout and stored assistant requests.</p>
<h2>What stays for a while</h2>
<p>Backup copies of our server, up to 30 days, and Google's own copies of sign-in data, up to 180 days. Requests in our private list on GitHub have no name or email; ask in the same message and we will remove them too.</p>
<p><a href="/privacy">Privacy policy</a></p>`);
