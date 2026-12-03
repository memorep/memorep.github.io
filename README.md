# Memorep

**Drill your chess opening repertoire straight from your Lichess studies.**

👉 https://memorep.github.io

Build your repertoire as a Lichess study (one chapter per opening, with all the branches you want to know).
Memorep turns every branch into a line and quizzes you on them, one by one, until you know them by heart.

## Features

- **Log in with Lichess** and pick which of your studies (private ones included) make up your repertoire.
- **Update from Lichess** any time: edit your study on Lichess, press the button, done.
- Every root-to-leaf branch is one **line**; a session asks every line once, in random order, playing as the chapter's orientation (White or Black).
- **Wrong move?** It is taken back. Try again, press **Show**, or open the position on the **Lichess analysis board**.
- If several of your moves are in the repertoire at one point, the others count as correct but you are told this line expects a different one.
- After each line: the **opening name** (from the Lichess openings dataset), the full line to step through, your comments/arrows from the study, and your mistakes.
- Optional **retry round** for the lines you got wrong.
- Premoves, take-back, progress bar, "last completed" date, resume where you left off.
- Works on phones and can be installed to the home screen (PWA). 9 languages.

No server, no account of its own: the app runs entirely in your browser. It only asks Lichess for read access to your
studies, and your progress stays on your device.

## Development

```
npm install
npm run dev
```

Pushing to `main` builds and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## Credits

- [chessground](https://github.com/lichess-org/chessground) and [chessops](https://github.com/niklasf/chessops) (GPL-3.0) by the Lichess team
- Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0)
- Flags: [flag-icons](https://github.com/lipis/flag-icons) (MIT)
- App icon knight: cburnett piece set by Colin M.L. Burnett (GPLv2+), rendered with `npm run icons`

## License

GPL-3.0-or-later, see [LICENSE](LICENSE).
