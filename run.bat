@echo off
echo Starting QueryBridge Backend and Frontend...
echo.

start "QueryBridge Backend" cmd /k "cd /d "%~dp0backend" && python main.py"
start "QueryBridge Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"

echo Backend running at http://localhost:8000
echo Frontend will be ready at http://localhost:5173
echo.
pause
