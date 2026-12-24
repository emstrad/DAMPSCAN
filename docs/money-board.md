# The money board on a wall

The board is `/staff/money-board.html` (Company, More, Money board). It needs a
screen, something to run it, and speakers.

## What to use
- An ordinary TV (not OLED: a number that sits still all day can burn in) and a
  small Windows mini PC behind it, on HDMI. An old laptop on HDMI works the same.
- Not the TV's own browser or a streaming stick: they sleep and block sound.

## Setting it up
1. On your own computer, signed in, open the board, Settings, Make a link. Copy
   it: it is shown once. It opens this board and nothing else.
2. On the mini PC, install Chrome, and make a shortcut whose target is
   `"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk --autoplay-policy=no-user-gesture-required "THE LINK"`
   (the second part lets it play sound without a tap).
3. Put that shortcut in the Startup folder (Windows key and R, `shell:startup`),
   and set the PC to sign in by itself, never sleep, and turn on after a power cut.
4. Settings, Try it, plays each moment. The buttons show when the mouse moves.

Lost the PC, or someone has the link: Settings, Switch it off, or Make a new link.

## How it works out the number
- Stripe is Stripe's live balance, with payouts still on their way to the bank.
- Tide has no feed. Type in what it shows (with any savings) in Settings; from
  then it follows Stripe's payouts, transfers in, pay and costs as they are
  recorded. Type it in again whenever the two differ.

## Sounds
Both are public domain (CC0) from freesound.org: `till.mp3` is "Cash Register
Purchase" by Zott820 (209578), `ching.mp3` is "Purchase Ka-Ching" by Qvantor (878619).
