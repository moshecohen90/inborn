Pod::Spec.new do |s|
  s.name           = 'Recorder'
  s.version        = '0.0.1'
  s.summary        = 'Long recordings for Inborn'
  s.description    = 'Records to disk while the phone is locked, cuts and converts audio for the speech model, and plays recordings back.'
  s.author         = 'Inborn'
  s.homepage       = 'https://inbornapp.com'
  s.license        = 'MIT'
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,swift}"
end
