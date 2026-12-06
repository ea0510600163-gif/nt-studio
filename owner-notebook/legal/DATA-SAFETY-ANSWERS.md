# Google Play Data safety — draft answers

> **Status today: not applicable.** NT Studio is a Windows desktop application distributed as an NSIS installer, not an Android app on Google Play. The form at https://support.google.com/googleplay/android-developer/answer/10787469 is required only for apps published on Play.
> These answers are prepared so that an Android port can be assessed quickly. They must be re-reviewed against the actual Android build, permissions and SDKs before any submission. This is not legal advice.

## If an Android version is ever submitted

Based on the current desktop behaviour (data is sent off-device only to providers the user configures):

| Form question | Draft answer | Why |
|---|---|---|
| Does your app collect or share any required user data? | **Yes** for an AI client | Prompts, files and images are transmitted to the model provider chosen by the user |
| Data types | **Messages → Other in-app messages**; **Files and docs**; **Photos** (only when the user attaches images); **App activity → Other user-generated content** (chat history, agent actions) | Matches what the app processes |
| Personal info (name, email, user IDs) | **No** | No account with the developer |
| Location | **No** | Never requested |
| Device or other IDs | **No** | No advertising ID, no device identifier collection |
| Contacts / calendar / health | **No** | Never accessed |
| Is data collected by the developer's server? | **No** | The developer operates no server; data goes from the device to the user-chosen provider |
| Shared with third parties | **Yes** — the model provider the user configures, search engines for web search, GitHub for publishing | All are user-initiated features |
| Purposes | **App functionality** | No analytics, advertising, or personalization by the developer |
| Is collection optional? | Core AI requests: **required** for the feature. Attachments, search, publishing, agent mode: **optional** | User chooses each action |
| Encrypted in transit? | **Yes** for data sent off device (HTTPS to providers). Local preview can be plain HTTP on localhost/LAN, which never leaves the device | Verify every Android SDK in the port |
| Can users request deletion? | **Yes** | Delete chats/projects in app; uninstall removes app data; provider-side deletion is handled with each provider |
| Prominent disclosure & consent | **Needed for a port** if data is accessed outside the app's primary function (screenshots, clipboard, files) | The desktop app relies on user action; Android needs runtime permissions and Play's consent rules |
| WebView content | Open-web browsing inside the preview does **not** need to be declared as collection by the app (per Play guidance). A page the app itself controls does | Keep the same separation in the port |
| Families / children | **No** | Professional tool, 18+ |

## Play policy areas to re-check for a port

- User Data policy and sensitive-permission declarations (screenshot/accessibility APIs are heavily restricted; an Android desktop-control agent may not be eligible for Play without an accessibility-API justification).
- AI-generated content policy.
- Data deletion option: the app must offer in-app deletion and a web deletion request route if accounts are created.
- Privacy policy URL on the store listing.
- Target API level, content rating, and malware/device-abuse policies.

## Not applicable to the Windows release

- Data safety form, content rating, target API level, Android permissions, account-deletion policy.
- Google Play payments/subscriptions.

For the Windows release, the relevant Google documents are the Gemini API terms and the API Terms of Service (see `05-GOOGLE-COMPLIANCE.md`), plus the app's own privacy policy and terms.
