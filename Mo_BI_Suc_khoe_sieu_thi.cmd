@echo off
cd /d "%~dp0"
node open-app.cjs
if errorlevel 1 pause
