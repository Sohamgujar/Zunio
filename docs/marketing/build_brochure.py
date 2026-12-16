"""Render zeroleak-brochure.html to PDF. Run: python docs/marketing/build_brochure.py [preview_dir]"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

here = Path(__file__).resolve().parent

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 794, "height": 1122})
    page.goto((here / "zeroleak-brochure.html").as_uri())
    page.evaluate("document.fonts.ready")
    page.pdf(path=str(here / "ZeroLeak-brochure.pdf"), prefer_css_page_size=True, print_background=True)
    if len(sys.argv) > 1:
        for i, section in enumerate(page.query_selector_all(".page"), 1):
            section.screenshot(path=str(Path(sys.argv[1]) / f"page{i}.png"))
    browser.close()
