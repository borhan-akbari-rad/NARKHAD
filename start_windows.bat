@echo off
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
 echo Python 3 is not installed or not added to PATH.
 echo Install Python 3 and enable Add Python to PATH.
 pause
 exit /b
)
if not exist .env (
 echo Creating a private administrator account...
 python setup_admin.py
)
if not exist data mkdir data
start "" http://127.0.0.1:8000
python backend\server.py
pause
