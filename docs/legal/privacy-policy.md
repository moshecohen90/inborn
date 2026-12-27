# Inborn Privacy Policy

Spec basis: §2.3, §5.1, §5.3, §11.1–§11.3, §15. Last edited 26 December 2026.

Effective date: 26 December 2026
Publisher and data controller: Cohen Apps (Israel)
Contact: support@inbornapp.com

---

## 1. The short version

Inborn records, takes dictation, reads papers you scan and writes them up on your device. Your recordings, papers, texts and settings stay on your phone or computer. **We do not collect, receive, store, sell or share any personal data.** The one exception is what you write to us by email (section 5). There are no accounts, no analytics, no crash reporting, no remote configuration and no push notifications. On Android the app does not hold the INTERNET permission, so it cannot open a network connection.

If you still use an earlier version, it may have features this page no longer describes. They also keep your content on the device.

Section 3 lists all the network activity there is. Each item is either performed by the app store or the operating system (not by Inborn), or started by you with a tap. What you share, or save outside Inborn, goes where you send it.

## 2. What Inborn does not do

- It does not create or require an account. No email, phone number, or sign-in of any kind.
- It does not send your recordings, scans, documents, questions or the texts it writes anywhere.
- It does not include any analytics, crash-reporting, attribution, A/B testing or remote-configuration software, from us or from anyone else.
- It does not assign you a device identifier or send a "ping" of any kind.
- It does not use the microphone, the camera or your files until you use a feature that needs them, such as recording, dictating, scanning a paper or opening a file. What it takes in is processed on the device.
- It does not sell or share personal information. Because nothing is collected, there is nothing to sell or share.

## 3. The complete list of network activity, by platform

### Android
None from the app. The release build does not declare the INTERNET permission (you can confirm this on the app's Google Play permissions page, which does not list "full network access"; the one entry Android's app info may show that Inborn did not declare, "Google Play license check", is added by Google Play itself when it builds the installed APKs from our app bundle and gives the app no network access). The following happen through Google, not through Inborn:

- **Model delivery.** The "Instant" model of earlier versions, and the larger models for listening and for writing in this one, are delivered by Google Play as asset packs (Play Asset Delivery), only after you choose one and tap Download. A small listening model comes inside the app. Google performs the download as it performs an app install or update, under its own privacy policy.
- **Purchases.** Premium is sold through Google Play Billing. Google processes the payment and holds the purchase record; Inborn only reads the purchase status on the device. We never see your name, email or payment details.
- **Offline speech and voices.** If you tap "Download the offline pack" for dictation, or choose a new voice in Android's own settings, Android's system services (Android System Intelligence, Google Text-to-Speech) download that pack under Google's privacy policy. Inborn takes no part in that download and still has no network permission.

### iOS and iPadOS
The app itself opens no connection by default.

- **Model delivery, every supported iOS version (iOS 17 and later).** When you ask for a model the app does not include, the app fetches that file over HTTPS from `models.inbornapp.com`, hosted on Cloudflare R2. The request carries the file's path and the technical information any HTTPS request carries, such as your IP address. It carries no identifier, no cookie and nothing about what you record or write. Cloudflare processes the IP address to serve the file, under its own privacy policy. We do not receive or keep logs of single requests. Your iOS App Privacy Report shows this address when a download runs.
- **Purchases.** Premium is sold through the App Store (StoreKit). Apple processes the payment and holds the purchase record; Inborn verifies the signed receipt on the device. We never see your name, email or payment details.

### Windows and macOS
- **Model delivery.** A model download you start fetches one file from `models.inbornapp.com`, exactly as described for iOS above. You can also open a model file you already have, with no network at all.
- **Purchases.** Through the Microsoft Store (Windows) or the Mac App Store, under their policies; or directly through Paddle, our reseller, which processes payment and issues a licence key. Paddle is an independent merchant of record and its privacy policy governs the purchase. Activating a licence key sends the key and a device-bound identifier to Paddle's licensing endpoint once, so the licence can be checked offline afterwards.

### Web version
The browser version downloads the model from the page's own origin (the same host that served the page) into the browser's own storage and runs it locally; the Proof page shows the origin, size and hash of what was downloaded. Nothing you type, say or open is sent to us. Your browser and operating system may make their own connections, which the page does not control. The web demo sets no cookies and loads no third-party scripts.

### Marketing website
`inbornapp.com` is served by Cloudflare, which processes the technical information any web request carries, such as your IP address, to deliver and protect the site. The site sets no advertising or tracking cookies.

## 4. Data that Apple, Google, Microsoft and Paddle process on their own behalf

When you install, update, rate or buy something, the store operator processes data (device information, purchase records, and, if you opted in at the operating-system level, crash and usage diagnostics). They do so as independent controllers under their own policies:

- Apple: https://www.apple.com/legal/privacy/
- Google: https://policies.google.com/privacy
- Microsoft: https://privacy.microsoft.com/privacystatement
- Paddle: https://www.paddle.com/legal/privacy

We receive only aggregate, non-identifying reports from the stores (for example, download counts by country). If you opted in to share diagnostics with Apple or Google, the operating system may pass anonymised crash reports to us; these contain stack traces, not your recordings, papers or texts.

## 5. Support email

If you write to support@inbornapp.com, we process your email address and whatever you choose to write, only to answer you. This is the single place where we hold personal data. Legal basis (where GDPR applies): our legitimate interest in answering you (Art. 6(1)(f) GDPR). Retention: we keep the thread only as long as we need it to answer you and deal with any follow-up, and longer only where the law requires it. If you attach a "Report a problem" file from the app, note that you choose what it contains; it is generated on the device and sent by you from your own mail app.

## 6. Your data on the device, and how to export or delete it

- **Text** is stored in an encrypted database on your device (SQLCipher): transcripts, notes, documents made from a dictation, the text read from papers, your questions and the answers, the corrections you keep under "Names and terms", and the search index. Its key is generated on the device and held by the platform's own secret store: the iOS Keychain, with the `WhenUnlockedThisDeviceOnly` attribute, so it never leaves this device and is in no backup; the Android Keystore; the macOS Keychain or the Windows Credential Manager on desktop.
- **Sound recordings, pictures of pages and files you import** are kept as ordinary files in the app's private storage on the device. They are not inside the encrypted database. The phone's own encryption and screen lock protect them, so keep your phone locked.
- **Web version exception:** in the browser, what you keep is stored in the browser's own storage without the app's encryption, protected only by your browser profile. The app says so on screen. Clearing the site's data removes it.
- **Do not count on a device backup.** On Android the app turns device backup off for what it stores. On iPhone and iPad it marks the database, recordings, papers and documents to be left out of device backups. The database key stays on this device, so a copy of the database moved elsewhere cannot be opened. Model files are public files and are stored unencrypted. Save or share what you want to keep before you change devices.
- **Access and portability:** you can copy or share the text and the sound of any recording and the text of any paper, and export your chats to a file. On Android you can also save a finished document or a sound file in the phone's own folders. A copy outside Inborn is no longer protected by it, and is not deleted with the item.
- **Deletion:** deleting a recording or a paper removes its files, its text and its notes from the device. You can also delete everything at once in the app's settings, and deleting the app deletes what it stored. We hold no copy, so there is nothing for us to delete and nothing we can bring back.

## 6a. Other people in your recordings and papers

A recording or a paper can hold information about other people, including sensitive information such as health or legal matters. You decide whether to record, what to keep and with whom to share it. In many places everyone has to agree before a conversation is recorded, and your profession may have its own rules. We do not receive this information and cannot answer requests about it; a person who wants to see or delete it should turn to whoever made the recording.

## 7. GDPR and UK GDPR

Inborn processes your recordings, papers and texts only on your own device, and we never receive them, so we are neither a controller nor a processor of them. If you use Inborn only for personal or household purposes, the GDPR does not apply to that use (Art. 2(2)(c) GDPR). If you use it for your work, you or your workplace decide why and how the information is used, and the duties of a controller are yours, including towards the people in it. The personal data we control is the support correspondence described in section 5. You have the right to ask us to access, correct or erase that correspondence, to object to its processing, and to complain to your supervisory authority. We do not transfer personal data internationally, other than the email you send us, which is handled by our email provider.

## 8. California (CCPA/CPRA) and other US state laws

We do not collect personal information as defined by the CCPA, and we do not sell or share personal information. This statement serves as our "Do Not Sell or Share My Personal Information" notice: there is nothing to opt out of. If you contact support, the only personal information involved is your email address, used to respond to you.

## 8a. Brazil, Japan, South Korea and Taiwan

Brazil (LGPD), Japan (APPI), South Korea (PIPA) and Taiwan (PDPA): Inborn collects no personal information, so none of it is used, shared, transferred abroad or kept. For support email, the purpose, legal basis, retention and rights in section 5 apply, and your email may be stored on servers outside your country (section 5). Person responsible for personal information (privacy officer / encarregado): the owner of Cohen Apps, support@inbornapp.com, +1-440-847-8502. A guardian's consent is needed before a child under 14 (South Korea) writes to us with personal details.

## 9. Children

Inborn is rated 13+ on the App Store and Teen on Google Play. It is not directed to children under 13 and we do not knowingly collect information from anyone; as described above, we collect no information from any user. The default Family-safe mode filters the AI's answers on the device.

## 10. Security

We run no server that receives your content. On the device: an encrypted database for text whose key the operating system holds, an optional app lock, optional screenshot blocking on Android, and a way to delete everything at once. Inborn's source code is public at github.com/moshecohen90/inborn, but nothing in this policy asks you to read it; the claims in section 3 are the kind you can check from outside the app, without our cooperation. The Android build's manifest can be checked with `aapt2 dump permissions`; the iOS App Privacy Report and any firewall (Little Snitch, NetGuard) will show the behaviour described in section 3.

## 11. Changes

We may change this policy. The current version is always on this page with its effective date, and where the law requires it we will tell you before a change takes effect.

## 12. Contact

Cohen Apps

Reach us by email at support@inbornapp.com or by phone on +1-440-847-8502. We have no physical reception and offer no
in-person service.
