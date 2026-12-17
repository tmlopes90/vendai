@echo off
chcp 65001 >nul
cd /d "%~dp0..\.."
node servidor\vendai-local.mjs convite
pause
