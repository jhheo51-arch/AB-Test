"""Compatibility entry point for the current dashboard regression."""
import runpy
from pathlib import Path
runpy.run_path(str(Path(__file__).with_name("check_verified_dashboard.py")),run_name="__main__")
