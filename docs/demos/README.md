<!-- spec: covers=docs/demos/*.yaml -->
# Demo videos

Before a release the developer sees the new part as a video. A demo here is a scenario file with captions; the factory's [recorder](https://github.com/pogodin/dim-forge/blob/main/factory/testing.md#demo-videos) plays it slowly in a phone-sized browser and shows every tap.

```bash
RECORD=first-workouts OUT=demo.mp4 npm run demo
```

`CAPTIONS=ru.json` puts the captions in another language: `{"caption in the demo": "caption on the video"}`. The translation stays out of the repository. Answers of the assistant are recorded ones, and the browser is not a phone: notifications and the back gesture need a real one.
