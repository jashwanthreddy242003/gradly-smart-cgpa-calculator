# Gradly — Smart CGPA Calculator

A student-focused academic dashboard for tracking semester grades, calculating SGPA and CGPA, reviewing performance trends, and exporting academic reports.

> Gradly is a client-side React application backed by Firebase Authentication and Cloud Firestore. The grade-point mapping and percentage conversion are configurable academic conventions; always verify them against your university's regulations.

## Features

- **Google sign-in** with Firebase Authentication.
- **Semester management** — add, edit, include/exclude, and remove semesters.
- **SGPA and CGPA tracking** using credit-weighted grade points.
- **Performance analytics** with semester charts and summary metrics.
- **Export tools** for PDF and Excel reports, plus browser printing.
- **Light and dark themes** with a responsive interface.
- **Cloud sync** through per-user Firestore records.

## Tech stack

- React 19, TypeScript, Vite
- Tailwind CSS 4
- Firebase Authentication and Cloud Firestore
- Recharts, Motion, Lucide
- ExcelJS, jsPDF, html2canvas

## Requirements

- Node.js 20.19+ or 22.12+ (recommended: current Node.js LTS)
- npm
- A Firebase project with Google Authentication and Cloud Firestore enabled

## Run locally

1. Clone the repository and enter the project directory:

   ```bash
   git clone https://github.com/jashwanthreddy242003/gradly-smart-cgpa-calculator.git
   cd gradly-smart-cgpa-calculator
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Configure Firebase:
   - Create or select a Firebase project.
   - Enable **Google** under Authentication → Sign-in method.
   - Create a Cloud Firestore database.
   - Configure the Firebase web app settings in `firebase-applet-config.json`.
   - Deploy the rules in `firestore.rules` and add your local/deployed domains to Firebase Authentication's authorized domains.

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open the local URL printed by Vite (the project config uses port **3000**).

## Quality checks

```bash
npm run typecheck
npm run lint
npm run build
```

Preview a production build:

```bash
npm run preview
```

## Firestore data model

- `users/{uid}` — profile fields and target GPA.
- `semesters/{semesterId}` — owner UID, year, semester name, subject list, inclusion flag, and timestamps.

The security rules require verified authentication and restrict records to their owner. Deploy and test rule changes with the Firebase Emulator Suite before using them with real student data.

## Academic calculation notes

Gradly currently maps grades as follows:

| Grade | Grade points |
| --- | ---: |
| O | 10 |
| A+ | 9 |
| A | 8 |
| B+ | 7 |
| B | 6 |
| C | 5 |
| F | 0 |

SGPA/CGPA are credit-weighted averages:

`sum(credit × grade point) / sum(credits)`

The current percentage display uses `CGPA × 9.5`. This is not a universal conversion formula. Confirm the applicable conversion rule with your institution before using the percentage in official applications.

## Security and configuration

- `firebase-applet-config.json` contains Firebase web-app configuration. Firebase web API keys identify a client project; they are not a substitute for Firestore Security Rules, Authentication restrictions, or API-key restrictions.
- Never commit private service-account JSON files, private keys, or production secrets.
- Do not expose a Gemini/API secret through Vite's `define` option or any browser bundle. If server-side AI features are added, keep secrets in a trusted server environment.
- Review `firestore.rules` whenever the data model changes. The rules are part of the app's security boundary.

## Project structure

```text
.
├── src/
│   ├── lib/             # Firebase setup and shared utilities
│   ├── App.tsx           # Main application and feature components
│   ├── index.css         # Global styles and Tailwind theme
│   └── main.tsx          # React entry point
├── firestore.rules       # Firestore access-control rules
├── firebase-applet-config.json
├── index.html
├── package.json
└── vite.config.ts
```

## Contributing

1. Create a feature branch.
2. Keep changes focused and preserve existing student data.
3. Run typecheck, lint, and production build.
4. Test authentication, semester CRUD, calculations, exports, and both themes before opening a pull request.

## License

No license file is currently included. All rights are reserved by the repository owner unless a license is added.
