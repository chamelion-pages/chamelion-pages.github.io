# Chamelion: Reliable Change Detection for Long-Term LiDAR Mapping in Transient Environments

This repository contains the GitHub Pages source for the [Chamelion project website](https://chamelion-pages.github.io/).
The paper is available from [IEEE](https://doi.org/10.1109/LRA.2026.3665079) and [arXiv](https://arxiv.org/abs/2602.08189).
The top Paper, arXiv, Code and Dataset buttons provide the resource links.

Preview locally with `python3 -m http.server 8000 --bind 127.0.0.1`.
Page edits do not publish themselves: review changes before committing or pushing.

## Saved-cloud demo

The demo shows Const-1F only, with 100 scans sampled across the full sequence.
Prior and Current share the same camera. Change detection uses the fixed final
map result and selected scan prediction; Cross visibility colors map and scan
confidence with viridis. GT is never substituted for predictions.
The demo loads frames on demand and does not upload data or execute a model.

Three.js r169 and OrbitControls are vendored under `static/vendor/three/`, with
their MIT license. The point-cloud samples come from the Chamelion dataset.
The dataset and pretrained weights use CC BY-NC-ND 4.0; the website template
license does not cover them.

This page is based on the template from Nerfies.

# Website License
<a rel="license" href="http://creativecommons.org/licenses/by-sa/4.0/"><img alt="Creative Commons License" style="border-width:0" src="https://i.creativecommons.org/l/by-sa/4.0/88x31.png" /></a><br />This work is licensed under a <a rel="license" href="http://creativecommons.org/licenses/by-sa/4.0/">Creative Commons Attribution-ShareAlike 4.0 International License</a>.
