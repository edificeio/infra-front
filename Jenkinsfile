#!/usr/bin/env groovy

pipeline {
  agent any
    environment {
      // Username/password credential: exposes NEXUS_NPM_USR and NEXUS_NPM_PSW
      NEXUS_NPM = credentials('nexus-npm-publish')
    }
    stages {
      stage('Init') {
        steps {
          checkout scm
          sh './build.sh clean init'
        }
      }
      stage('Build') {
        steps {
          sh './build.sh build'
        }
      }
      stage('Publish') {
        steps {
          configFileProvider([configFile(fileId: '.npmrc-infra-front', variable: 'NPMRC')]) {
            sh 'cp $NPMRC .npmrc'
            sh './build.sh publish'
          }
        }
      }
      // TODO(ENABLING-1454): make Nexus blocking once consumers read @edifice.io/infra-front from it
      // Requires @edifice.io/toolkit on Nexus with the same dist-tag (internal alias)
      stage('Publish Nexus') {
        steps {
          // Transition: a Nexus failure marks the build unstable without undoing npmjs
          catchError(buildResult: 'UNSTABLE', stageResult: 'FAILURE') {
            configFileProvider([
              configFile(fileId: '.npmrc-infra-front-nexus', variable: 'NPMRC'),
              configFile(fileId: 'nexus-rename.js', variable: 'NEXUS_RENAME')
            ]) {
              sh 'cp $NPMRC .npmrc && cp $NEXUS_RENAME nexus-rename.js'
              // Nexus uses basic auth: NPM_TOKEN carries base64(user:password) for _auth
              sh 'export NPM_TOKEN=$(printf "%s:%s" "$NEXUS_NPM_USR" "$NEXUS_NPM_PSW" | base64 | tr -d "\\n") && ./build.sh publishNexusNpm'
            }
          }
        }
      }
    }
}

