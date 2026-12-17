# powershell -File tts.ps1 <lines.json> <outDir> <vi|en> : reads every line aloud into a .wav with a
# voice that is part of Windows. Works offline, nothing leaves this machine.
param([string]$Lines, [string]$Out, [string]$Lang = 'vi')
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-Op($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }
$s = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$s.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Language -like "$Lang-*" -and $_.DisplayName -notmatch 'Mark' } | Select-Object -First 1
$s.Options.SpeakingRate = $(if ($Lang -eq 'vi') { 1.12 } else { 0.9 })
$items = [IO.File]::ReadAllText($Lines, [Text.Encoding]::UTF8) | ConvertFrom-Json
foreach ($i in $items) {
  $file = Join-Path $Out $i.file
  if (Test-Path $file) { continue }
  $st = Wait-Op ($s.SynthesizeTextToStreamAsync($i.text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $r = New-Object Windows.Storage.Streams.DataReader($st.GetInputStreamAt(0))
  $null = Wait-Op ($r.LoadAsync([uint32]$st.Size)) ([uint32])
  $b = New-Object byte[] $st.Size
  $r.ReadBytes($b)
  [IO.File]::WriteAllBytes($file, $b)
}
Write-Output "voice: $($s.Voice.DisplayName), $($items.Count) lines"
