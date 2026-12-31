@echo off
title Gallery Frame - Preview PC
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview-server.ps1" -Port 8484 -OpenBrowser
