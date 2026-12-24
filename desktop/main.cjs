const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const target = process.env.KRCS_ADMIN_URL;
if (!target || !target.startsWith('https://')) throw new Error('Set KRCS_ADMIN_URL to the HTTPS administration URL before launching.');
function createWindow(){const win=new BrowserWindow({width:1440,height:950,minWidth:900,minHeight:650,icon:path.join(__dirname,'../assets/logo/icon-512.png'),webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});win.loadURL(target);win.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith('https://'))shell.openExternal(url);return {action:'deny'};});}
app.whenReady().then(createWindow);app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});
