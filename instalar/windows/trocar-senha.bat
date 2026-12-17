@echo off
chcp 65001 >nul
cd /d "%~dp0..\.."
set /p LOGIN=E-mail ou login do usuario: 
node servidor\vendai-local.mjs senha %LOGIN%
pause
