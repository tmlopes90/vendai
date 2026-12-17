@echo off
chcp 65001 >nul
title VendAI - servidor local
cd /d "%~dp0..\.."
node servidor\vendai-local.mjs
echo.
echo O servidor parou. Feche esta janela ou aperte uma tecla para reiniciar.
pause >nul
"%~f0"
