#!/bin/bash
# Run from Terminal or Finder. Never put passwords in command arguments.
set +x
set -euo pipefail
umask 077
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
repo=github.com/madiers/piano-midi
environment=macos-signing
keydir="$HOME/Library/Application Support/Piano MIDI Signing"
csr="$HOME/Downloads/Piano MIDI.certSigningRequest"
key="$keydir/signing.key"
openssl=/usr/bin/openssl

fail() { echo "$*" >&2; exit 1; }
[[ -t 0 && "$(uname)" == Darwin ]] || fail 'Run this helper in Terminal on your Mac.'
command -v gh >/dev/null || fail 'Install GitHub CLI and run gh auth login first.'
gh api --hostname github.com repos/madiers/piano-midi/environments/"$environment" --silent

if [[ ! -f "$key" ]]; then
  echo "1. Create a new private key and a certificate request for Piano MIDI"
  echo "2. Use an existing Developer ID Application .p12 export"
  read -r -p "Choose 1 or 2: " choice
  case "$choice" in
    1)
      [[ ! -e "$csr" && ! -e "$keydir" ]] || fail 'A signing directory or request already exists. Check it before continuing.'
      echo "Choose a strong passphrase for the local signing key and save it in your password manager."
      read -rs -p 'New passphrase (hidden): ' passphrase
      echo
      read -rs -p 'Confirm passphrase: ' confirm
      echo
      [[ "$passphrase" == "$confirm" && ${#passphrase} -ge 12 ]] || fail 'Use matching passphrases of at least 12 characters.'
      mkdir -m 700 "$keydir"
      "$openssl" genrsa -aes256 -passout fd:3 -out "$key" 2048 3<<<"$passphrase"
      "$openssl" req -new -sha256 -key "$key" -passin fd:3 3<<<"$passphrase" -out "$csr" \
        -subj '/CN=Piano MIDI Developer ID Application'
      "$openssl" req -in "$csr" -verify -noout
      echo "Upload ONLY $csr to Apple for a Developer ID Application certificate."
      echo "Download the .cer, then run this helper again."
      open -R "$csr"
      open 'https://developer.apple.com/account/resources/certificates/add'
      exit 0 ;;
    2) ;;
    *) fail 'Cancelled.' ;;
  esac
fi

file=$(osascript -e 'POSIX path of (choose file with prompt "Select your Apple Developer ID Application .cer or exported .p12")')
tmp=$(mktemp -d)
cleanup() {
  rm -f "$tmp/leaf.cer" "$tmp/leaf.pem" "$tmp/signing.p12"
  rmdir "$tmp"
}
trap cleanup EXIT
case "$file" in
  *.cer)
    [[ -f "$key" ]] || fail 'This Mac has no matching Piano MIDI private key.'
    "$openssl" x509 -inform DER -in "$file" -out "$tmp/leaf.pem"
    password=$("$openssl" rand -hex 32)
    echo 'Enter your local signing key passphrase to create the encrypted certificate bundle.'
    "$openssl" pkcs12 -export -inkey "$key" -in "$tmp/leaf.pem" -out "$tmp/signing.p12" \
      -passout fd:3 3<<<"$password"
    bundle="$tmp/signing.p12" ;;
  *.p12)
    bundle="$file"
    read -rs -p 'Export password for the .p12: ' password
    echo
    [[ -n "$password" ]] || fail 'A password-protected bundle is required.'
    "$openssl" pkcs12 -in "$bundle" -passin fd:3 -clcerts -nokeys -out "$tmp/leaf.pem" 3<<<"$password"
    "$openssl" pkcs12 -in "$bundle" -passin fd:3 -noout -info 3<<<"$password" 2>&1 |
      grep -i 'Shrouded Keybag' >/dev/null || fail 'Export the certificate with its encrypted private key.' ;;
  *) fail 'Choose a .cer or .p12 file.' ;;
esac

subject=$("$openssl" x509 -in "$tmp/leaf.pem" -noout -subject -nameopt multiline)
grep -Eq 'commonName[[:space:]]*= Developer ID Application:' <<<"$subject" ||
  fail 'Expected a Developer ID Application certificate.'
team=$(awk '/organizationalUnitName *=/ {print $NF}' <<<"$subject")
[[ "$team" =~ ^[A-Z0-9]{10}$ ]] || fail 'Cannot identify the Apple Developer team.'
"$openssl" x509 -in "$tmp/leaf.pem" -outform DER -out "$tmp/leaf.cer"
security verify-cert -q -p codeSign -c "$tmp/leaf.cer"
echo "This will grant the $repo $environment workflow signing access for Apple team $team."
echo "Create a dedicated app-specific password at https://account.apple.com under Sign-In and Security."
read -r -p 'Apple Account email: ' account
read -rs -p 'Apple app-specific password (hidden): ' app_password
echo
[[ "$account" == *@* && "$app_password" =~ ^[a-zA-Z]{4}(-[a-zA-Z]{4}){3}$ ]] ||
  fail 'Expected an Apple Account email and a dedicated xxxx-xxxx-xxxx-xxxx password.'

set_secret() { gh secret set "$1" --repo "$repo" --env "$environment"; }
printf %s "$account" | set_secret APPLE_ID
printf %s "$team" | set_secret APPLE_TEAM_ID
printf %s "$app_password" | set_secret APPLE_APP_SPECIFIC_PASSWORD
printf %s "$password" | set_secret MAC_CSC_KEY_PASSWORD
"$openssl" base64 -A -in "$bundle" | set_secret MAC_CSC_LINK
unset password app_password
echo 'Starting a signing and notarization check without publishing.'
gh workflow run release.yml --repo "$repo" --ref main -f platform=macos-check
open 'https://github.com/madiers/piano-midi/actions/workflows/release.yml'
