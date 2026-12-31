@echo off
cd /d "%~dp0"
py -3.11 -I desk.py
if errorlevel 1 pause
