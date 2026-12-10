# Registers (or refreshes) AlanBlogSchemaDaily: daily 07:00 local (UK PC = Europe/London),
# StartWhenAvailable so a missed run catches up after sleep. Logs under
# %LOCALAPPDATA%\AlanBlogSchemaDaily\logs. Run:
#   powershell -ExecutionPolicy Bypass -File scripts\install-blog-schema-daily-task.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$vbs = Join-Path $PSScriptRoot "run-blog-schema-daily-hidden.vbs"
$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbs`""
$at7 = Get-Date "07:00"
$trigger = New-ScheduledTaskTrigger -Daily -At $at7
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "AlanBlogSchemaDaily" -Action $action -Trigger $trigger -Settings $settings `
  -Description "Schema Tools: daily missing blog post JSON (four files per new slug only)" -Force | Out-Null
$task = Get-ScheduledTask -TaskName "AlanBlogSchemaDaily"
$info = Get-ScheduledTaskInfo -TaskName "AlanBlogSchemaDaily"
[pscustomobject]@{
  TaskName = $task.TaskName
  State    = $task.State
  NextRun  = $info.NextRunTime
  Settings = ($task.Settings | Select-Object StartWhenAvailable, MultipleInstances, ExecutionTimeLimit)
} | Format-List | Out-String | Write-Host