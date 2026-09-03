---
name: Python publish installer
description: Replit publishing environments can expose Python without the pip module while uv remains available.
---

Use `uv` to install Python dependencies during artifact publishing when the builder reports `No module named pip`; target the active interpreter and keep the project’s requirements file as the dependency source.

**Why:** The development environment may support pip through a separate toolchain, but the publish builder’s Python environment is not guaranteed to include the pip module.

**How to apply:** In a Python artifact’s production build command, use `uv pip install --python "$(command -v python)" -r requirements.txt` before the compile/build step.