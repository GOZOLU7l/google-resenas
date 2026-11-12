@echo off
REM Arranca ResenaTap en http://localhost:3000 y abre el navegador.
REM No cierres esta ventana mientras uses la pagina (cerrarla apaga el servidor).
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando dependencias por primera vez...
  call npm install || goto :error
)
call npm run dev -- --open
goto :eof

:error
echo.
echo Hubo un error instalando las dependencias.
pause
