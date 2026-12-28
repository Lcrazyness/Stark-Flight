# Model export

The GLB files in `assets/models/` are generated from the authoring code in `src/armor.js` and `src/props.js`.

To rebuild them, serve the repo (for example `python3 -m http.server 8080`), open
`http://localhost:8080/tools/export-models.html` in a browser, and run `await exportAll()` in the console.
Save each returned base64 string as `assets/models/<name>.glb` (decode with `atob`), or run the headless
export script described in the pull request.
