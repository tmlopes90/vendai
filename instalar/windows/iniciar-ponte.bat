@echo off
chcp 65001 >nul
title VendAI - ponte de impressao
cd /d "%~dp0..\.."
node servidor\vendai-ponte.mjs
echo.
echo A ponte parou. Aperte uma tecla para reiniciar.
pause >nul
"%~f0"
