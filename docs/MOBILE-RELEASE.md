# FinCom on iPhone and Android: how to put it in the stores

For the owner. Everything here works **on your phone**. No laptop needed.
The app is built and uploaded by **Codemagic**, a website that builds apps for you.

Store rules and prices change. Where this guide says **"check"**, look at the current page before you pay or submit.

The app is published **in your company's name**. That is the main path below.

---

## What is ready (in the code)

- One app, **FinCom**, for iPhone and Android. Clients, staff and owners each see their own screens, as on the website.
- Take a photo of a bill, or pick a PDF / bank statement, and it uploads.
- Android: **Share → FinCom** from WhatsApp, Gallery or Files sends a photo or PDF into FinCom.
- A bar at the bottom: **Today · Upload · Reports · Ask FinCom · More**. Ask FinCom shows only where the firm has the assistant switched on.
- Excel and PDF downloads (reports, MIS pack, Tally files) open the phone's **Save or share** sheet: Files / Drive, WhatsApp, email.
- Optional lock: fingerprint, Face ID or phone PIN (Settings → Firm account).
- **Delete my account** (Settings → Firm account): sends a deletion request to FinCom support. Apple requires this.
- "You're offline" screen. Work done offline is sent when the internet is back.
- For now the app uses the **testing (staging) database**. One switch changes it to live later.

---

## A. Accounts (in your company's name)

Do these first. They take days, so start today.

### A1. Get a D-U-N-S number (free)

Both Apple and Google ask for it for a company account.

1. On your phone, open Safari or Chrome.
2. Search **"Apple D-U-N-S lookup"** and open Apple's page (developer.apple.com → D-U-N-S Number lookup).
3. Type your company details. Apple first checks whether you already have a number.
4. If none is found, press **Submit** to request one. It is free through Apple.
5. Keep these ready, typed **exactly as on your company's registration** (Certificate of Incorporation / partnership deed / GST certificate):
   - Legal name of the company (not a short name or brand name)
   - Registered address
   - Company phone number
   - Your name and your role
6. Dun & Bradstreet (D&B) may email or phone you to confirm. Answer them.
7. Wait. It usually takes **about 5 working days**, sometimes up to 2 weeks (check Apple's page for the current time).
8. After you get the number, Apple may need **1–2 more days** before it accepts it.

**This helps a lot:**
- A website on your company's own domain (for example **fincom.live**).
- An email on that same domain (for example **name@fincom.live**), not Gmail.
- The person who signs up must be **allowed to sign for the company** (director, partner, or owner). If that is not you, they must do it or authorise you.

### A2. Apple Developer Program (organisation)

Cost: **US$99 a year, about ₹8,500** (check the current price in the app).

1. Install the **Apple Developer** app from the App Store on your iPhone.
2. Sign in with an **Apple Account** (Apple ID). Best: a new one made with your company email.
3. Turn on **two-factor authentication** for that Apple Account (iPhone Settings → your name → Sign-In & Security).
4. In the Apple Developer app: **Account → Enroll Now**.
5. Choose **Organisation** (company). Enter the D-U-N-S number and the legal name exactly as D&B has it.
   - If the app does not offer organisation sign-up in India, open **developer.apple.com/programs/enroll** in Safari and continue there.
6. Apple **will phone you** to check that you can sign for the company. Keep your phone on. They may ask for documents.
7. Pay the fee when Apple asks.
8. Wait for the email **"Welcome to the Apple Developer Program"**. Usually a few days (check).

### A3. Google Play Console (organisation)

Cost: **US$25, once** (check the current fee).

1. Open **play.google.com/console** in Chrome on your phone. Tap the menu → tick **Desktop site** (the console is easier that way).
2. Sign in with a Google account for the company (best: your company email).
3. Choose **an organisation** as the account type.
4. Enter the **D-U-N-S number**, legal name and address, a contact phone and email, and your company website.
5. Pay the fee.
6. Google checks your identity and the company. Upload what it asks for. This can take a few days (check).
7. Google may ask you to **prove you own the website** (it shows the steps; we can help).

**Testers rule:** new **personal** Play accounts must first run a closed test with **12 testers for 14 days** before they can publish (as of 2026). **Organisation accounts are not under this rule** as far as Google's help pages say today — **check** when your account is ready; if Google shows the rule to you, we will set up the 12 testers.

> **Footnote – individual (personal) accounts.** Possible on both stores with only your own name and ID: no D-U-N-S, faster. But the store shows **your personal name** as the seller, not the company, and Google's 12-testers-for-14-days rule applies. Not recommended for FinCom.

---

## B. Codemagic (builds the app for you)

### B1. Sign up and add the code

1. Open **codemagic.io** in Chrome / Safari on your phone (desktop site helps).
2. **Sign up with GitHub**. Allow Codemagic to see the repository **testingtdsdesk**.
3. **Add application** → choose **testingtdsdesk** → project type **Other** / "codemagic.yaml".
4. Codemagic finds the file **codemagic.yaml**. It has two jobs: **android-release** and **ios-release**.
5. Branch: pick the branch with the app (**next-mobile** until it is merged).

The free plan has a limited number of build minutes each month (check codemagic.io/pricing).

### B2. The Apple key (lets Codemagic sign and upload the iPhone app)

1. Open **appstoreconnect.apple.com** in Safari. Tap **aA** → **Request Desktop Website**.
2. **Users and Access** → **Integrations** → **App Store Connect API** → **Team Keys** → **+**.
3. Name: **Codemagic**. Access: **App Manager**. Press **Generate**.
4. **Download API Key** (a file ending .p8). **You can download it only once.** Save it in Files / Google Drive.
5. Note the **Issuer ID** (top of the page) and the **Key ID** (in the row).
6. In Codemagic: **Team settings** → **Integrations** → **Developer Portal** → **Connect**.
7. Name it exactly **FinCom ASC**. Paste Issuer ID and Key ID, upload the .p8 file. **Save**.

### B3. The Android key (signs every Android update)

1. In Codemagic: **Team settings** → **Code signing identities** → **Android keystores**.
2. **Generate keystore** (if offered), or upload one. Reference name: **fincom_keystore**.
3. **Download the keystore file and its passwords, and keep them safe for ever** (Google Drive and a second place).
   Every future update must be signed with the same key. Google Play's "Play App Signing" can help if it is lost, but do not count on it.

### B4. The Google Play key (lets Codemagic upload to Play)

Do this after the app exists in Play Console (D2).

1. Play Console (desktop site) → **Setup** → **API access**.
2. Follow its steps to link a **Google Cloud project** and **create a service account**.
3. In Google Cloud, open the service account → **Keys** → **Add key** → **JSON**. A file downloads.
4. Back in Play Console → **Users and permissions** → invite the service account's email → give it **Release** rights for FinCom.
5. In Codemagic: **Team settings** → **Environment variables** → group **google_play** → add
   **GCLOUD_SERVICE_ACCOUNT_CREDENTIALS**, paste the whole JSON file, tick **Secret**.
   (Google can take up to a day before the new key works.)

### B5. Start a build

1. Codemagic → FinCom → **Start new build**.
2. Choose the branch and the job (**ios-release** or **android-release**). **Start**.
3. About 15–30 minutes. You get an email when it ends. If it fails, send us the link.

---

## C. Apple App Store

1. App Store Connect (desktop site) → **Apps** → **+** → **New App**.
2. Platform **iOS**. Name **FinCom** (if taken, e.g. "FinCom – Bills & Books"). Language English (India) or English (U.K.).
3. Bundle ID: **com.fincom.app**. SKU: **fincom-ios**. Access: Full.
4. Run **ios-release** in Codemagic. The app arrives in **TestFlight** (wait for "Processing" to finish).
5. **TestFlight** → **Internal Testing** → add yourself → install **TestFlight** from the App Store → open FinCom from there. Check it.
6. App page → fill in:
   - **Screenshots** (we provide them, sized for Apple).
   - Description, keywords, support URL (we provide: docs/store-listing.md).
   - **Privacy Policy URL** (we provide the page).
   - Category: **Finance** (second: **Business**).
7. **App Privacy** → **Get Started**. Answer:
   - Do you collect data? **Yes**.
   - **Contact info**: Name, Email address.
   - **Financial info**: Other financial info (bills, bank statements, amounts).
   - **User content**: Photos or videos; Other user content (documents).
   - For each: **Linked to the user: Yes**. **Used for tracking: No**. Purpose: **App functionality**.
8. **Account deletion** (Apple asks): in the app, Settings → Firm account → **Delete my account**. It sends a request to the support desk (Console → support tickets, subject "Delete my account"). **You must act on each one within 30 days** and email the person. Nothing is deleted automatically.
9. **App Review Information**: a **demo login** (email + password) with made-up data — we will create it. Notes: "FinCom is for businesses and their accountants. Sign in with the demo account. Tap Upload → Take photo to upload a bill. Settings → Firm account → Delete my account sends a deletion request."
10. **Export compliance**: already answered in the app (standard HTTPS only).
11. Choose the build → **Add for Review** → **Submit**. Review is often 1–3 days (check).

---

## D. Google Play

1. Play Console → **Create app**. Name **FinCom**. App. **Free**. Accept the declarations.
2. **First upload by hand** (Google needs this once):
   - Run **android-release** in Codemagic. Download the **.aab** file from the build page.
   - Play Console → **Testing** → **Internal testing** → **Create new release** → upload the .aab → **Save** → **Review release** → **Start rollout**.
   - Add yourself as tester (Testers tab), open the link on your Android phone, install.
3. Now do **B4**. From then on Codemagic uploads to **internal testing** by itself.
4. **App content** (left menu → Policy → App content):
   - **Privacy policy**: the URL we provide.
   - **App access**: "Some functionality is restricted" → give the **demo login**.
   - **Ads**: No.
   - **Content rating**: questionnaire → category **Utility / productivity** → answer No to violence etc.
   - **Target audience**: **18 and over**.
   - **Data safety**:
     - Collects data: **Yes**. Shared with third parties: **No**.
     - **Personal info**: Name, Email address.
     - **Financial info**: Other financial info.
     - **Photos and videos**: Photos. **Files and docs**: Files and docs.
     - All: collected, **required**, purpose **App functionality**, **encrypted in transit: Yes**, users can ask to **delete**: Yes (give the email for it).
   - **Financial features** declaration (if asked): FinCom does bookkeeping; it does not lend money or move money.
5. **Store listing** (Grow → Store presence → Main store listing): short and full description, icon (512×512), feature graphic (1024×500), phone screenshots — we provide them.
6. **Production** → **Create new release** → choose the build → **Rollout** (start with 20% if you like). Review can take a few days (check).

---

## E. What we (the assistant) will provide

- Screenshots at each store's sizes (Apple's 6.9-inch set; Play's 2:1 phone set).
- Store text: name, subtitle, short and full description, keywords — draft in **docs/store-listing.md**.
- Privacy policy page text and its web address.
- A **demo account** with made-up data for Apple and Google reviewers.
- Changing the app to the **live database** when you say go (FINCOM_ENV in codemagic.yaml).

## Not done yet (honest list)

- iPhone **Share to FinCom** needs an extra part of the app (a "share extension"); planned later. On iPhone, use Take photo or Upload bills.
- **Sign in with Google** is hidden inside the app (Google does not allow it in app windows). Email + password works.
- **Push reminders** are wired but off until the Apple push key and the Firebase file (google-services.json) are added in Codemagic. Until then Apple may email a warning after an upload: **"Missing Push Notification Entitlement"**. It is only a warning; ignore it. We switch push on (with that entitlement) when you are ready.

## Your next steps, in order

1. Request the **D-U-N-S** number (A1). Today.
2. When it arrives: **Apple** organisation enrolment (A2) and **Google Play** organisation account (A3).
3. Meanwhile: **Codemagic** sign-up and repository (B1).
4. After Apple says welcome: Apple key in Codemagic (B2), create the app (C1–C3), run **ios-release**.
5. After Google approves: Android key (B3), create the app (D1), run **android-release**, upload by hand once (D2), then B4.
6. Tell us; we send screenshots, texts, privacy page and demo login. You submit (C11, D6).
