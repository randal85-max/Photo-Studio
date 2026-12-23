# PhotoStudio 2.0
Developed by CA Randal Rodrigues

## Run
- Windows: double-click `PhotoStudio.exe` (needs Microsoft Edge or Google Chrome).
- Any OS: `python PhotoStudio.py` (Python 3.8+, no extra packages).

## Build from source
    npm install
    npm run package        # type check, build UI, write release/PhotoStudio.py
    pip install pyinstaller    # on Windows, then:
    pyinstaller --onefile --noconsole --name PhotoStudio --version-file app/version_info.txt release/PhotoStudio.py

## Layout
    src/engine      pixels, render loop, pan/zoom, file I/O (no React)
    src/store       Zustand UI state
    src/components  menu, options bar, tool dock, viewport, panels, dialogs
    app             Python launcher and packaging
