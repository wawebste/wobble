#!/bin/bash
# Adds "Wobbly Pencil TV" to a Steam Deck, Steam Machine or other SteamOS device.
# Run it in Desktop Mode. It needs no password and changes nothing outside your home folder.
#
#   Install:  curl -fsSL https://wawebste.github.io/wobble/steam/install.sh | bash
#   Remove:   curl -fsSL https://wawebste.github.io/wobble/steam/install.sh | bash -s -- --remove
#
# Using your own copy of the game? Put its address after "bash -s --".
set -euo pipefail

SITE="https://wawebste.github.io/wobble/"
CHROME="com.google.Chrome"
APP_DIR="$HOME/.local/share/wobbly-pencil-tv"
DESKTOP_FILE="$HOME/.local/share/applications/wobbly-pencil-tv.desktop"
PROFILE="$HOME/.var/app/$CHROME/wobbly-pencil-tv"
ART_DIR="$HOME/Pictures/Wobbly Pencil"

say() { printf '\n%s\n' "$*"; }
fail() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }

remove() {
  rm -rf "$APP_DIR" "$PROFILE" "$ART_DIR"
  rm -f "$DESKTOP_FILE"
  say "Removed. To take it out of your Steam library, choose it there, then Manage > Remove non-Steam game."
  echo "Google Chrome was left installed. You can remove it in Discover."
}

in_steam() {
  local f
  for f in "$HOME"/.local/share/Steam/userdata/*/config/shortcuts.vdf "$HOME"/.steam/steam/userdata/*/config/shortcuts.vdf; do
    if [ -f "$f" ] && grep -aq "wobbly-pencil-tv" "$f"; then return 0; fi
  done
  return 1
}

main() {
  if [ "${1:-}" = "--remove" ]; then remove; return; fi
  [ -n "${1:-}" ] && SITE="${1%/}/"
  [[ "$SITE" =~ ^https?://[A-Za-z0-9._~:/-]+$ ]] || fail "that doesn't look like a web address: $SITE"
  [ "$(id -u)" -ne 0 ] || fail "run this without sudo."
  command -v flatpak >/dev/null || fail "this needs Flatpak, which comes with SteamOS."
  curl -fsSL -o /dev/null "${SITE}index.html" || fail "couldn't open $SITE. Check the internet connection."

  if flatpak info "$CHROME" >/dev/null 2>&1; then
    say "Google Chrome is already installed."
  else
    say "Installing Google Chrome. This can take a few minutes..."
    flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo </dev/null
    flatpak install --user -y flathub "$CHROME" </dev/null || fail "Chrome didn't install. Install Google Chrome from Discover, then run this again."
  fi
  # Lets Chrome see controllers. It can read the device list, not change it.
  flatpak override --user --filesystem=/run/udev:ro "$CHROME"

  say "Setting up Wobbly Pencil TV..."
  mkdir -p "$APP_DIR" "$ART_DIR" "$(dirname "$DESKTOP_FILE")"
  curl -fsSL -o "$APP_DIR/icon.png" "${SITE}steam/icon.png" || fail "couldn't download the icon."
  local pic
  for pic in cover wide banner; do
    curl -fsSL -o "$ART_DIR/$pic.png" "${SITE}steam/$pic.png" || echo "Skipped the $pic picture."
  done

  cat > "$APP_DIR/launch.sh" <<LAUNCH
#!/bin/bash
# Opens the TV display full screen, in its own Chrome profile.
# WebRtcHideLocalIpsWithMdns is off so the tablets can find this device directly on the home network.
unset LD_PRELOAD
exec flatpak run $CHROME \\
  --user-data-dir="$PROFILE" \\
  --kiosk --no-first-run --no-default-browser-check --password-store=basic \\
  --autoplay-policy=no-user-gesture-required --hide-crash-restore-bubble \\
  --disable-features=Translate,WebRtcHideLocalIpsWithMdns \\
  "${SITE}?tv"
LAUNCH
  chmod +x "$APP_DIR/launch.sh"

  cat > "$DESKTOP_FILE" <<ENTRY
[Desktop Entry]
Type=Application
Name=Wobbly Pencil TV
Comment=Show the drawing and scores on this screen
Exec="$APP_DIR/launch.sh"
Icon=$APP_DIR/icon.png
Categories=Game;
Terminal=false
ENTRY
  chmod +x "$DESKTOP_FILE"

  if in_steam; then
    say "Updated. It's already in your Steam library."
  elif command -v steamos-add-to-steam >/dev/null && steamos-add-to-steam "$DESKTOP_FILE" </dev/null; then
    say "Done. Wobbly Pencil TV was sent to your Steam library, under Non-Steam."
  else
    say "Almost done. Open the application menu, find Wobbly Pencil TV, right-click it and choose Add to Steam."
  fi
  echo "Return to Gaming Mode and start it from there."
}

main "$@"
