"""Macros for the StratoWeave Guide, loaded by the Zensical macros plugin."""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def define_env(env):
    @env.macro
    def changelog():
        """Return CHANGELOG.md without its title, for the releases page.

        CHANGELOG.md gives image paths from the repository root, where GitHub
        resolves them. The releases page is in docs/, so the docs/ prefix is
        dropped.
        """
        text = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
        return text.split("\n", 2)[2].replace("](docs/", "](")
