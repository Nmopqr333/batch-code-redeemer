# Batch Code Redeemer

A small Firefox extension that redeems a list of **your own** promo codes on the
callofduty.com redeem page, one after another, while you're logged in.

You paste the codes, press **Deploy**, and it handles the rest for each code:
type it, click Redeem, read the result, go back, and move on to the next.

> Not affiliated with, endorsed by, or connected to Activision or Call of Duty.
> Automating actions on a website may go against that site's terms of service.
> Use it at your own risk, only for codes you legitimately own, and keep the delay reasonable.

## Features
- **Paste codes in any format**: one per line, comma-separated, or joined with `//`
  (e.g. `7X5F-XXXXX-XXXX//7X5G-XXXXX-XXXX//`). Codes split across lines are rejoined,
  and duplicates are removed.
- **Remembers your paste** if the popup closes, so you can build up a list from several places.
- **Reads each result**: Redeemed (with the reward, e.g. "15 MINUTES OF 2XP"),
  Already used, Invalid, or Unclear.
- **Pauses itself and waits for you** on a CAPTCHA, a login form, or a "slow down"
  message. It never tries to get around any of them.
- **Progress bar, counters and a log** you can copy as tab-separated text.
- **Stores nothing outside your browser.** No data collection, no network requests of its own.

## Install
**Temporary (for development):**
1. Download or clone this repository.
2. In Firefox, open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and choose `manifest.json`.

Firefox removes temporary add-ons when it restarts.

**Permanent:** install a signed `.xpi` from the
[Releases](../../releases) page, if one has been published there: drag it into a Firefox window.

## Use
1. Log in on callofduty.com yourself and open the redeem page.
2. Click the extension icon, paste your codes and press **Deploy**.
3. Keep that tab open and in front. Keep only one callofduty.com tab open.

**Abort** puts any untried codes back in the box.

## If the site changes
- **The code box or button isn't found:** open **Advanced selectors** in the popup and
  enter CSS selectors for them.
- **Results show as "Unclear":** the site's wording has changed. Update `PATTERNS` at
  the top of `content.js`.

Logs appear in the page console (F12), prefixed with `[Batch Code Redeemer]`.

## Files
| File | Purpose |
|---|---|
| `manifest.json` | Extension definition (Manifest V2, Firefox 140+) |
| `content.js` | Runs on the redeem page: fills codes, clicks Redeem, reads results |
| `popup.html` / `popup.js` | The toolbar popup |
| `icon.svg` | Icon |

## License
MIT. See [LICENSE](LICENSE).
