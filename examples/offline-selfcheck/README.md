# offline-selfcheck

- 拷走本目录、断网、只需要 Node 18+，即可独立复核 9 个变体的主题行 / 预览文本 / 变量一致性。
- 运行：`cd examples/offline-selfcheck && node run.mjs`
- 本目录不含网络访问，只读本目录内的 `templates/`（9 份 `.html` + 9 份 `.txt` + `manifest.json` 的逐字节副本）；副本与主目录的一致性由 `scripts/check.mjs` 的防漂移用例守着。
