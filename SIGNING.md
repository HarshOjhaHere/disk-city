# Signing the installers

Right now the installers are not code-signed. That is why Windows shows "Windows protected your PC"
and a Mac asks you to right-click → Open the first time. The app itself is safe either way. Signing
only proves who built it.

The build is already set up for signing. Add the secrets below under **Settings → Secrets and
variables → Actions** on GitHub, and the next tagged release is signed automatically. With no secrets,
the build carries on unsigned, as it does now.

(Update signing is a separate thing and already works: the `TAURI_SIGNING_PRIVATE_KEY` secret signs
the update files so installed copies only accept real updates.)

## Windows

You need a code signing certificate as a `.pfx` file plus its password.

| Secret | What goes in it |
|---|---|
| `WINDOWS_CERTIFICATE` | the `.pfx` file, base64-encoded: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("cert.pfx"))` |
| `WINDOWS_CERTIFICATE_PASSWORD` | the `.pfx` password |

Where to get a certificate:
- **Free for open source:** SignPath Foundation (signpath.org) signs open-source projects for free. You apply,
  and they sign through their own service rather than handing you a `.pfx`. If you are accepted, their GitHub
  action replaces the step above.
- **Paid:** an OV certificate from a certificate authority costs about $200–400 a year. Since 2023 these come on a
  hardware token or in a cloud key store, so ask the seller for a way to sign from GitHub Actions.
  SmartScreen warnings fade as more people download a signed installer.
- **Azure Trusted Signing:** about $10 a month. At the time of writing it is open to companies, and to individuals
  in some countries only.

## macOS

You need a paid Apple Developer account (about $99 a year).

| Secret | What goes in it |
|---|---|
| `APPLE_CERTIFICATE` | your "Developer ID Application" certificate exported as `.p12`, base64-encoded |
| `APPLE_CERTIFICATE_PASSWORD` | the `.p12` password |
| `APPLE_SIGNING_IDENTITY` | e.g. `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_ID` | the Apple ID email of the developer account |
| `APPLE_PASSWORD` | an app-specific password made at appleid.apple.com |
| `APPLE_TEAM_ID` | your 10-character team ID |

With these set, the build signs the app and has Apple notarize it, so it opens with no warning.
