Pod::Spec.new do |s|
  s.name           = 'ShareTarget'
  s.version        = '0.0.1'
  s.summary        = 'Removes what the share extension leaves in the App Group'
  s.description    = 'The share extension copies a shared file into the App Group for Inborn to take in; this deletes the copy afterwards, and all of them on a wipe.'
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
