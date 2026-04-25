# Sign Language Trainer (ASL MVP)

Web app to learn sign language using actual hand signs via webcam tracking (MediaPipe Hands).

## Includes

- Live webcam hand landmark tracking
- First lesson for ASL signs `A-E`
- Real-time detected sign + confidence
- Hold-to-complete feedback loop before moving to next sign

## Run

Use any static server from the project root:

```bash
npx serve .
```

Then open:

- `http://localhost:3000/sign-language-trainer/`

## Notes

- This MVP uses heuristic handshape recognition for basic static signs only.
- Recognition quality depends on camera angle, lighting, and hand position.
