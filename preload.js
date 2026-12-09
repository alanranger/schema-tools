// Preload script to expose Electron context to renderer
// Note: Preload scripts must use CommonJS, not ES modules
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
  buildDesktop: () => ipcRenderer.invoke('build-desktop'),
  openExe: (exePath) => ipcRenderer.invoke('open-exe', exePath),
  getExePath: () => ipcRenderer.invoke('get-exe-path'),
  openDevTools: () => ipcRenderer.invoke('open-devtools'),
  getAppBuildMetadata: () => ipcRenderer.invoke('get-app-build-metadata'),
  saveAndDeploySchema: (fileName, jsonContent) => ipcRenderer.invoke('save-and-deploy-schema', { fileName, jsonContent }),
  batchDeploySchemas: (files, options = {}) => ipcRenderer.invoke('batch-deploy-schemas', { files, options }),
  readSchemaFile: (fileName) => ipcRenderer.invoke('read-schema-file', fileName),
  checkFileExists: (fileName) => ipcRenderer.invoke('check-file-exists', fileName),
  listLandingSchemaFiles: () => ipcRenderer.invoke('list-landing-schema-files'),
  deleteSchemaFile: (fileName) => ipcRenderer.invoke('delete-schema-file', fileName),
  batchDeleteSchemaFiles: (fileNames) => ipcRenderer.invoke('batch-delete-schema-files', fileNames),
  readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
  writeFile: (filePath, content) => ipcRenderer.invoke('write-file', { filePath, content }),
  saveSchemaToOutputs: (fileName, jsonContent) => ipcRenderer.invoke('save-schema-to-outputs', { fileName, jsonContent }),
  runNodeScript: (scriptName, args = []) => ipcRenderer.invoke('run-node-script', { scriptName, args }),
  httpGetManual: (url) => ipcRenderer.invoke('http-get-manual', url),
  onServerLog: (callback) => {
    ipcRenderer.on('server-log', (event, data) => callback(data));
  },
  onBuildProgress: (callback) => {
    ipcRenderer.on('build-progress', (event, data) => callback(data));
  },
  onBuildComplete: (callback) => {
    ipcRenderer.on('build-complete', (event, data) => callback(data));
  },
  onBuildError: (callback) => {
    ipcRenderer.on('build-error', (event, data) => callback(data));
  },
});

