#!/usr/bin/env groovy

pipeline {
  agent any
    stages {
      stage('Init') {
        steps {
          checkout scm
          // .npmrc is untracked: drop any copy left by an interrupted Nexus publish
          sh 'rm -f .npmrc nexus-rename.js package.json.npmjs'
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
      // Consumers need @edifice.io/toolkit on Nexus for the aliased spec; publishing does not check it
      stage('Publish Nexus') {
        // TODO(ENABLING-1454): drop once Nexus holds the toolkit versions these branches
        // depend on (2.0.0 for master, ^1.0.0 for develop-integration): until then their
        // package would publish fine but could not be installed
        when {
          expression {
            return !((env.GIT_BRANCH ?: '').replaceFirst('^origin/', '') in ['master', 'develop-integration'])
          }
        }
        steps {
          // Transition: a Nexus failure marks the build unstable without undoing npmjs
          catchError(buildResult: 'UNSTABLE', stageResult: 'FAILURE') {
            // Read here, not in a global environment: a missing credential must not block npmjs
            withCredentials([usernamePassword(credentialsId: 'nexus-npm-publish', usernameVariable: 'NEXUS_NPM_USR', passwordVariable: 'NEXUS_NPM_PSW')]) {
              configFileProvider([
                configFile(fileId: '.npmrc-infra-front-nexus', variable: 'NPMRC'),
                configFile(fileId: 'nexus-rename.js', variable: 'NEXUS_RENAME')
              ]) {
                sh 'cp $NPMRC .npmrc && cp $NEXUS_RENAME nexus-rename.js'
                // Nexus uses basic auth: NPM_TOKEN carries base64(user:password) for _auth;
                // set +x keeps it out of the log (Jenkins only masks the raw password)
                sh 'set +x; export NPM_TOKEN=$(printf "%s:%s" "$NEXUS_NPM_USR" "$NEXUS_NPM_PSW" | base64 | tr -d "\\n") && ./build.sh publishNexusNpm'
              }
            }
          }
        }
        post {
          always {
            // The Nexus .npmrc reads ${NPM_TOKEN}: left in the workspace, it breaks the next
            // build's yarn install (yarn 1 fails on an undefined variable), npmjs included
            sh 'rm -f .npmrc nexus-rename.js package.json.npmjs'
          }
        }
      }
    }
}

