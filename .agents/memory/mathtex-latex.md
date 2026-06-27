---
name: MathTex LaTeX rendering in Manim Studio
description: How to make MathTex/Tex work in Manim without a system LaTeX install
---

## The Problem
Manim 0.20.1 needs a LaTeX compiler (latex/pdflatex/xelatex/lualatex) + dvisvgm to render MathTex.
System packages `texlive`, `texlive-full`, `texlive-combined-full`, `dvisvgm` are all NIX_PACKAGE_UNAVAILABLE.
`tectonic` IS available as a system package; `pdf2svg` IS available.

## The Solution
Create two wrapper scripts in `backend/bin/` and prepend `backend/bin` to PATH when spawning Manim.

### `backend/bin/pdflatex` (wrapper → tectonic)
Parses pdflatex-style args (`-interaction=batchmode`, `-output-directory=<dir>`, etc.), ignores most, calls:
`tectonic --outdir <dir> <texfile>`

### `backend/bin/dvisvgm` (wrapper → pdf2svg)
Manim calls: `dvisvgm --pdf --page=1 --no-fonts --verbosity=0 --output=<svg> <pdf>`
Wrapper translates to: `pdf2svg <pdf> <svg> <page>`
Use absolute path to pdf2svg: `/nix/store/cdcfn2gw6hn164qzq8cjskad98bs9wwp-pdf2svg-0.2.4/bin/pdf2svg`

### Code injection (`artifacts/api-server/src/routes/jobs.ts`)
Prepend to every scene.py before writing:
```python
import manim as _ms
_ms.config.tex_template = _ms.TexTemplate(tex_compiler="pdflatex", output_format=".pdf")
del _ms
```

**Why:** Manim doesn't know about "tectonic" as a compiler name — only "latex", "pdflatex", "xelatex", "lualatex" are valid. By using "pdflatex" we hook into the PDF output path, which then calls our dvisvgm wrapper for conversion.

**How to apply:** Any time this project needs to support MathTex/Tex rendering. If pdf2svg path changes (Nix store hash), update the dvisvgm wrapper script.
