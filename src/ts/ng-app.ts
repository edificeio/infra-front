// Copyright © WebServices pour l'Éducation, 2014
//
// This file is part of ENT Core. ENT Core is a versatile ENT engine based on the JVM.
//
// This program is free software; you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation (version 3 of the License).
//
// For the sake of explanation, any module that communicate over native
// Web protocols, such as HTTP, with ENT Core is outside the scope of this
// license and could be license under its own terms. This is merely considered
// normal use of ENT Core, and does not fall under the heading of "covered work".
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.

import { $ } from "./libs/jquery/jquery";
import { idiom as lang, idiom as idiom } from "./idiom";
import { http, Http } from "./http";
import { Collection, Model, model } from "./modelDefinitions";
import { bootstrap } from "./lib";
import { ui as UI } from "./ui";
import { Behaviours } from "./behaviours";
import { currentLanguage, routes, appPrefix, infraPrefix } from "./globals";
import { template } from "./template";
import { moment, frLocales } from "./libs/moment/moment";
import { _ } from "./libs/underscore/underscore";
import { angular } from "./libs/angular/angular";
import { notify, skin, RTE, navigationGuardService } from "./entcore";
import { ng } from "./ng-start";
import * as directives from "./directives";
import { Me } from "./me";
import httpAxios from "axios";
import { initThemeDirective, initThemeLegacyDirective } from "./theme";
import { addZendeskGuideWidget } from "./zendesk/zendeskGuide";

let ui = UI;
var module = angular
  .module(
    "app",
    ["ngSanitize", "ngRoute"],
    [
      "$interpolateProvider",
      function ($interpolateProvider) {
        $interpolateProvider.startSymbol("[[");
        $interpolateProvider.endSymbol("]]");
      },
    ]
  )
  .config([
    "$sceDelegateProvider",
    function ($sceDelegateProvider) {
      $sceDelegateProvider.resourceUrlWhitelist([
        // Allow same origin resource loads.
        "self",
        // Allow loading from our assets domain. **.
        (window as any).CDN_DOMAIN + "/**",
      ]);
    },
  ])
  .factory("route", [
    "$rootScope",
    "$route",
    "$routeParams",
    function ($rootScope, $route, $routeParams) {
      const routes = {};
      let currentAction = undefined;
      let currentParams = undefined;

      $rootScope.$on(
        "$routeChangeSuccess",
        function ($currentRoute, $previousRoute) {
          if (
            routes[$route.current.action] instanceof Array &&
            (currentAction !== $route.current.action ||
              (currentParams !== $route.current.params &&
                !(
                  Object.getOwnPropertyNames($route.current.params).length === 0
                )))
          ) {
            currentAction = $route.current.action;
            currentParams = $route.current.params;

            routes[$route.current.action].forEach((r) => r($routeParams));
            setTimeout(function () {
              ui.scrollToId(window.location.hash.split("#")[1]);
            }, 100);
          }
        }
      );

      return function (setRoutes) {
        for (let prop in setRoutes) {
          if (!routes[prop]) {
            routes[prop] = [];
          }
          routes[prop].push(setRoutes[prop]);
        }
      };
    },
  ])
  .factory("model", [
    "$timeout",
    function ($timeout) {
      var fa = Collection.prototype.trigger;
      Collection.prototype.trigger = function (event) {
        $timeout(
          function () {
            fa.call(this, event);
          }.bind(this),
          10
        );
      };

      var fn = Model.prototype.trigger;
      Model.prototype.trigger = function (event, eventData) {
        $timeout(
          function () {
            fn.call(this, event, eventData);
          }.bind(this),
          10
        );
      };

      return model;
    },
  ])
  .factory("xmlHelper", function () {
    return {
      xmlToJson: function (xml, accumulator, stripNamespaces, flatten) {
        var nodeName;
        var that = this;
        if (!accumulator) accumulator = {};
        if (!stripNamespaces) stripNamespaces = true;
        if (flatten == null) flatten = true;

        if (stripNamespaces && xml.nodeName.indexOf(":") > -1) {
          nodeName = xml.nodeName.split(":")[1];
        } else {
          nodeName = xml.nodeName;
        }
        if ($(xml).children().length > 0) {
          if (!flatten) accumulator[nodeName] = [];
          else accumulator[nodeName] = {};
          _.each($(xml).children(), function (child) {
            if (!flatten)
              accumulator[nodeName].push(
                that.xmlToJson(child, {}, stripNamespaces, flatten)
              );
            else
              return that.xmlToJson(
                child,
                accumulator[nodeName],
                stripNamespaces,
                flatten
              );
          });
        } else {
          accumulator[nodeName] = $(xml).text();
        }
        return accumulator;
      },
    };
  })
  .factory("httpWrapper", function () {
    return {
      wrap: function (name, fun, context) {
        var scope = this;
        if (typeof fun !== "function") return;
        if (typeof scope[name] !== "object") scope[name] = {};
        if (scope[name].loading) return;
        scope[name].loading = true;

        var args = [];
        for (var i = 3; i < arguments.length; i++) args.push(arguments[i]);

        var completion = function () {
          scope[name].loading = false;
          scope.$apply();
        };

        var xhrReq;
        if (context) {
          xhrReq = fun.apply(context, args);
        } else {
          xhrReq = fun.apply(scope, args);
        }
        if (xhrReq && xhrReq.xhr) xhrReq.xhr.complete(completion);
        else completion();
      },
    };
  });
initThemeDirective(module);
initThemeLegacyDirective(module);
//routing
if (routes.routing) {
  module.config(["$routeProvider", routes.routing]);
}

for (let directive in directives) {
  ng.directives.push(directives[directive]);
}

//directives
module.directive("container", [
  "$timeout",
  function ($timeout) {
    return {
      restrict: "E",
      scope: true,
      template: '<div ng-include="templateContainer"></div>',
      controller: [
        "$scope",
        "$attrs",
        function (scope, attributes) {
          scope.tpl = template;

          let attrTemplate = attributes.template;
          this.template = attrTemplate;

          let fct: () => void = function () {
            //use timeout to force reload template (like a scope.apply)
            $timeout(function () {
              scope.templateContainer = template.containers[attrTemplate];
              if (scope.templateContainer === "empty") {
                scope.templateContainer = undefined;
              }
            }, 0);
          };

          template.watch(attrTemplate, fct);
          scope.$on("$destroy", function () {
            template.unwatch(attrTemplate, fct);
          });

          if (attrTemplate) {
            scope.templateContainer = template.containers[attrTemplate];
          }
        },
      ],
    };
  },
]);

module.directive("colorSelect", function () {
  return {
    restrict: "E",
    scope: {
      ngModel: "=",
    },
    replace: true,
    template:
      "" +
      '<div class="color-picker" ng-class="{ opened: pickColor }">' +
      '<button class="colors-opener" type="button"></button>' +
      '<div class="colors-list">' +
      '<button type="button" ng-repeat="color in colors" class="[[color]]" ng-click="setColor(color)"></button>' +
      "</div>" +
      "</div>",
    link: function (scope, element, attributes) {
      scope.colors = [
        "orange",
        "red",
        "purple",
        "blue",
        "green",
        "black",
        "white",
        "transparent",
      ];
      scope.setColor = function (color) {
        scope.ngModel = color;
      };

      element.find(".colors-opener").on("click", function (e) {
        scope.pickColor = !scope.pickColor;
        scope.$apply("pickColor");
        e.stopPropagation();
        $("body, .main").one("click", function () {
          scope.pickColor = false;
          scope.$apply("pickColor");
        });
      });
    },
  };
});

module.directive("soundSelect", function () {
  return {
    restrict: "E",
    transclude: true,
    scope: {
      ngModel: "=",
      ngChange: "&",
      visibility: "@",
    },
    template:
      '<div><audio ng-src="[[ngModel]]" controls ng-if="ngModel" style="cursor: pointer"></audio>' +
      '<button ng-click="display.userSelecting = true"><i18n>audio.pick</i18n></button>' +
      '<lightbox show="display.userSelecting" on-close="userSelecting = false;">' +
      '<div ng-if="display.userSelecting">' +
      "<media-library " +
      'visibility="selectedFile.visibility"' +
      'ng-change="updateDocument()" ' +
      'ng-model="selectedFile.file" ' +
      "file-format=\"'audio'\">" +
      "</media-library>" +
      "</div>" +
      "</lightbox>" +
      "</div>",
    link: function (scope, element, attributes) {
      scope.display = {};
      scope.selectedFile = { file: {}, visibility: "protected" };

      scope.selectedFile.visibility = scope.$parent.$eval(
        attributes.visibility
      );
      if (!scope.selectedFile.visibility) {
        scope.selectedFile.visibility = "protected";
      }
      scope.selectedFile.visibility =
        scope.selectedFile.visibility.toLowerCase();

      scope.updateDocument = function () {
        scope.display.userSelecting = false;
        var path = "/workspace/document/";
        if (scope.selectedFile.visibility === "public") {
          path = "/workspace/pub/document/";
        }
        scope.ngModel = path + scope.selectedFile.file._id;
        scope.$apply("ngModel");
        scope.ngChange();
      };
      element.on("click", "audio", function () {
        scope.userSelecting = true;
        scope.$apply("userSelecting");
      });
    },
  };
});

module.directive("mediaSelect", function () {
  return {
    restrict: "E",
    transclude: true,
    replace: true,
    scope: {
      ngModel: "=",
      multiple: "=",
      ngChange: "&",
      fileFormat: "=",
      label: "@",
      class: "@",
      value: "@",
      mytooltip: "@",
    },
    template:
      '<div><input type="button" class="pick-file [[class]]" tooltip="[[mytooltip]]" />' +
      '<lightbox show="userSelecting" on-close="userSelecting = false;">' +
      '<div ng-if="userSelecting">' +
      '<media-library ng-change="updateDocument()" ng-model="selectedFile.file" multiple="multiple" file-format="fileFormat" visibility="selectedFile.visibility"></media-library>' +
      "</div>" +
      "</lightbox>" +
      "</div>",
    compile: function (element, attributes) {
      if (!attributes.mytooltip && attributes.tooltip) {
        console.warn(
          "tooltip attribute is deprecated on media-select tag, use mytooltip instead."
        );
        element.attr("mytooltip", attributes.tooltip);
        element.removeAttr("tooltip");
        attributes.mytooltip = attributes.tooltip;
        delete attributes.tooltip;
      }

      return function (scope, element, attributes) {
        //link: function(scope, element, attributes){
        scope.selectedFile = { file: {}, visibility: "protected" };
        scope.selectedFile.visibility = scope.$parent.$eval(
          attributes.visibility
        );
        if (!scope.selectedFile.visibility) {
          scope.selectedFile.visibility = "protected";
        }
        scope.selectedFile.visibility =
          scope.selectedFile.visibility.toLowerCase();

        if (!scope.mytooltip) {
          element.find("input").removeAttr("tooltip");
        }

        attributes.$observe("label", function (newVal) {
          element.find("[type=button]").attr("value", lang.translate(newVal));
        });

        scope.$watch("fileFormat", function (newVal) {
          if (newVal === undefined) {
            scope.fileFormat = "img";
          }
        });
        scope.updateDocument = function () {
          scope.userSelecting = false;
          var path = "/workspace/document/";
          if (scope.selectedFile.visibility === "public") {
            path = "/workspace/pub/document/";
          }
          scope.ngModel = path + scope.selectedFile.file._id;
          scope.$apply("ngModel");
          scope.ngChange();
        };
        element.find(".pick-file").on("click", function () {
          scope.userSelecting = true;
          scope.$apply("userSelecting");
        });
      };
    },
  };
});

module.directive("filesPicker", function () {
  return {
    restrict: "E",
    transclude: true,
    replace: true,
    template: '<input type="button" ng-transclude />',
    scope: {
      ngChange: "&",
      ngModel: "=",
    },
    link: function (scope, element, attributes) {
      element.on("click", function () {
        var fileSelector = $("<input />", {
          type: "file",
        })
          .hide()
          .appendTo("body");
        if (attributes.multiple !== undefined) {
          fileSelector.attr("multiple", true);
        }

        fileSelector.on("change", function () {
          scope.ngModel = fileSelector[0].files;
          scope.$apply();
          scope.$eval(scope.ngChange);
          scope.$parent.$apply();
        });
        fileSelector.click();
        fileSelector.trigger("touchstart");
      });
    },
  };
});

module.directive("filesInputChange", function () {
  return {
    restrict: "A",
    scope: {
      filesInputChange: "&",
      file: "=ngModel",
    },
    link: function ($scope, $element) {
      $scope.$watch("file", function (newVal: FileList, oldVal: FileList) {
        if (newVal !== oldVal) {
          if (!newVal) $element[0].value = "";
        }
      });
      $element.bind("change", function () {
        $scope.file = $element[0].files;
        $scope.$apply();
        $scope.filesInputChange();
        $scope.$apply();
      });
    },
  };
});

module.directive("iconsSelect", function () {
  return {
    restrict: "E",
    scope: {
      options: "=",
      class: "@",
      current: "=",
      change: "&",
    },
    link: function (scope, element, attributes) {
      var current;
      scope.separateIcon = attributes.hasOwnProperty("separateIcon");

      var updateCurrent = function () {
        scope.current.id = current.id;
        scope.current.icon = current.icon;
        scope.current.text = current.text;
      };

      scope.$watch(
        "options",
        function () {
          if (scope.options && scope.options.length) {
            current = _.findWhere(scope.options, {
              id: scope.current.id,
            });
            updateCurrent();

            element.bind("change", function () {
              current = _.findWhere(scope.options, {
                id: element.find(".current").data("selected"),
              });
              updateCurrent();
              scope.$eval(scope.change);
              scope.$apply();
            });
          }
        },
        true
      );
    },
    template: `
			<div ng-class="{'drop-down-block': !separateIcon}">
				<div ng-if="separateIcon" class="current fixed cell twelve" data-selected="[[current.id]]">
					<i class="[[current.icon]]"></i>
					<span translate content="[[current.text]]"></span>
				</div>
				<article ng-if="!separateIcon" class="current cell twelve medium-block-container" data-selected="[[current.id]]">
					<div class="flex-row drop-down-label no-margin no-border">
						<i class="arrow no-margin right-spacing"></i>
						<i class="[[current.icon]] cell no-2d no-margin right-spacing-twice"></i>
						<i class="[[current.icon === 'default' ? 'none' : current.icon]] cell no-1d no-margin right-spacing-twice"></i>
						<h2 class="cell-ellipsis"><a translate content="[[current.text]]"></a></h2>
					</div>
				</article>
				<div class="options-list icons-view">
				<div class="wrapper">
					<div class="cell three option" data-value="[[option.id]]" data-ng-repeat="option in options">
						<i class="[[option.icon]] no-2d"></i>
						<i class="[[option.icon === 'default' ? 'none' : option.icon]] no-1d"></i>
						<span translate content="[[option.text]]"></span>
					</div>
				</div>
			</div>
		`,
  };
});

module.directive("preview", function () {
  return {
    restrict: "E",
    template:
      '<div class="row content-line"><div class="row fixed-block height-four">' +
      '<div class="four cell fixed image clip text-container"></div>' +
      '<div class="eight cell fixed-block left-four paragraph text-container"></div>' +
      "</div></div>",
    replace: true,
    scope: {
      content: "=",
    },
    link: function ($scope, $element, $attributes) {
      $scope.$watch("content", function (newValue) {
        var fragment = $(newValue);
        $element.find(".image").html(fragment.find("img").first());

        var paragraph = _.find(fragment.find("p"), function (node) {
          return $(node).text().length > 0;
        });
        $element.find(".paragraph").text($(paragraph).text());
      });
    },
  };
});

module.service("tracker", [
  "$document",
  "$location",
  "$rootScope",
  (function () {
    // Tracker should be defined in its own source file, instead of locally.
    var Tracker = function ($document, $location, $rootScope) {
      this.$document = $document;
      this.$location = $location;
      this.$rootScope = $rootScope;
      this.type = "none";
      this.params = {};
      this.isInitialized = false;
      this.hasOptedIn = false;
    };
    Tracker.prototype.init = function () {
      var self = this;
      http()
        .get("/analyticsConf")
        .done(function (data) {
          if (
            data &&
            typeof data.type === "string" &&
            data.type.trim().length > 0 &&
            data[data.type.trim()]
          ) {
            self.initFromType(data.type, data[data.type]);
          }
        })
        .error(function (error) {
          // silent fail
        });
    };
    Tracker.prototype.initFromType = function (type, params) {
      if (!this.isInitialized) {
        this.isInitialized = true;
        this.type = type;
        this.params = params;
        switch (type) {
          case "matomo":
            try {
              var _paq = (window["_paq"] = window["_paq"] || []);
              _paq.push(["setRequestMethod", "POST"]);
              if (params.UserId) _paq.push(["setUserId", params.UserId]);
              if (params.Profile)
                _paq.push(["setCustomDimension", 1, params.Profile]);
              if (params.School)
                _paq.push(["setCustomDimension", 2, params.School]);
              if (params.Project)
                _paq.push(["setCustomDimension", 3, params.Project]);
              /* tracker methods like "setCustomDimension" should be called before "trackPageView" */
              _paq.push(["trackPageView"]);
              _paq.push(["enableLinkTracking"]);
              (function () {
                _paq.push(["setTrackerUrl", params.url + "matomo.php"]);
                _paq.push(["setSiteId", params.siteId]);
                var d = document,
                  g = d.createElement("script"),
                  s = d.getElementsByTagName("script")[0];
                g.type = "text/javascript";
                g.async = true;
                g.src = params.url + "ode.js";
                s.parentNode.insertBefore(g, s);
              })();

              // Retrieve current optin value
              var thisTracker = this;
              _paq.push([
                function () {
                  thisTracker.hasOptedIn = !this.isUserOptedOut();
                  thisTracker.$rootScope.$digest();
                },
              ]);

              if (params.detailApps && window.entcore.template) {
                // Check the doNotTrack apps filter.
                if (
                  angular.isArray(params.doNotTrack) &&
                  model &&
                  model.me &&
                  angular.isArray(model.me.apps)
                ) {
                  // Retrieve app from current URL.
                  for (var i = 0; i < model.me.apps.length; i++) {
                    if (
                      model.me.apps[i] &&
                      model.me.apps[i].address &&
                      model.me.apps[i].name &&
                      this.$location
                        .absUrl()
                        .indexOf(model.me.apps[i].address) !== -1 &&
                      params.doNotTrack.indexOf(model.me.apps[i].name) !== -1
                    ) {
                      // Don't intercept calls to th template's engine, see below.
                      return;
                    }
                  }
                }

                // BIG AWFUL HACK to intercept calls to the template engine's open function :
                var self = this;
                var encapsulatedFunction = window.entcore.template.open;
                // intercept calls to the template engine
                window.entcore.template.open = function (name, view) {
                  var ret = encapsulatedFunction.apply(
                    window.entcore.template,
                    arguments
                  );
                  if ("main" === name) {
                    // Build a virtual URL for this template
                    view = view || "unknown";
                    var url =
                      self.$location.absUrl().split("#")[0] + "/" + view;
                    self.trackPage(self.$document[0].title + " - " + name, url);
                  }
                  return ret;
                };
                // END OF BIG AWFUL HACK
              }
            } catch (e) {
              console.error(
                'Invalid tracker object. Should look like {"siteId": 99999, "url":"http://your.matomo.server.com/"}"',
                e
              );
            }
            break;
          default:
            break;
        }
      }
    };
    Tracker.prototype.trackPage = function (title, url) {
      switch (this.type) {
        case "matomo":
          // Then let's track single-page applications routes, too.
          var _paq = (window["_paq"] = window["_paq"] || []);
          _paq.push(["setDocumentTitle", title]);
          _paq.push(["setCustomUrl", url]);
          _paq.push(["trackPageView"]);
          break;
        default:
          break;
      }
    };
    Tracker.prototype.trackEvent = function (
      category: string,
      action: string,
      name?: string,
      value?: number
    ) {
      switch (this.type) {
        case "matomo":
          var _paq = (window["_paq"] = window["_paq"] || []);
          let event: any[] = ["trackEvent", category, action];
          if (typeof name === "string") {
            name = name.trim();
            if (name.length > 0) event.push(name);
          }
          if (typeof value === "number") event.push(value);
          _paq.push(event);
          break;
        default:
          break;
      }
    };
    Tracker.prototype.saveOptIn = function () {
      switch (this.type) {
        case "matomo":
          var _paq = (window["_paq"] = window["_paq"] || []);
          _paq.push(this.hasOptedIn ? ["forgetUserOptOut"] : ["optUserOut"]);
          break;
        default:
          break;
      }
    };
    return Tracker;
  })(),
]);

const profileTypes = () => {
  switch (model.me.type) {
    case "ENSEIGNANT":
      return "teacher";
    case "ELEVE":
      return "student";
    case "PERSRELELEVE":
      return "relative";
    case "PERSEDUCNAT":
      return "personnel";
    default:
      return model.me.type;
  }
};

// Compact "Edifice" icon mark, shown once the page has scrolled.
const EDIFICE_MARK_SVG = `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g clip-path="url(#edifice-assistance-mark-clip)"><path d="M12.3607 0H5.63574V1.98663H12.3607V0Z" fill="white"/><path d="M8.99998 1.94877C4.5758 1.94877 0.99 5.55054 0.99 9.99441H17.01C17.01 5.55054 13.4242 1.94877 8.99998 1.94877Z" fill="#C8D3FE"/><path d="M12.6785 12.1763C12.497 12.4797 12.2767 12.7621 12.0205 13.0164C11.2121 13.8215 10.1394 14.265 8.99997 14.265C7.86153 14.265 6.78888 13.8215 5.97941 13.0164C5.17094 12.2113 4.72034 11.1389 4.70938 9.99638V9.99338H0.99C0.99 9.99338 0.99 9.99438 0.99 9.99538C0.99 10.0074 0.99 10.0194 0.99 10.0314C1.03087 14.4393 4.60072 18 8.99897 18C12.6555 18 15.7389 15.5387 16.6989 12.1753H12.6775L12.6785 12.1763Z" fill="white"/></g><defs><clipPath id="edifice-assistance-mark-clip"><rect width="18" height="18" fill="white"/></clipPath></defs></svg>`;

// Full "Edifice" wordmark, shown by default (page not scrolled).
const EDIFICE_WORDMARK_SVG = `<svg width="81" height="18" viewBox="0 0 225 50" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g clip-path="url(#edifice-assistance-wordmark-clip)"><path d="M201.851 5.39963C189.565 5.39963 179.601 15.4045 179.601 27.7486H224.101C224.101 15.4045 214.141 5.39963 201.851 5.39963Z" fill="#C8D3FE"/><path d="M212.071 33.8134C211.567 34.6562 210.955 35.4406 210.243 36.1471C207.997 38.3834 205.018 39.6156 201.853 39.6156C198.69 39.6156 195.711 38.3834 193.462 36.1471C191.216 33.9108 189.965 30.9318 189.934 27.7582V27.7498H179.603C179.603 27.7498 179.603 27.7526 179.603 27.7554C179.603 27.7888 179.603 27.8222 179.603 27.8555C179.716 40.0996 189.632 49.9905 201.85 49.9905C212.007 49.9905 220.572 43.1536 223.239 33.8107H212.068L212.071 33.8134Z" fill="white"/><path d="M154.433 27.8152C154.464 24.6666 155.699 21.7099 157.914 19.4903C160.132 17.2707 163.073 16.0469 166.194 16.0469H176.243V5.74994H166.047C154.057 5.8306 144.348 15.6158 144.237 27.7179H144.235C144.235 27.754 144.235 27.793 144.235 27.8291C144.235 27.8625 144.235 27.8959 144.235 27.9293C144.348 40.0314 154.057 49.8165 166.044 49.8944H176.24V39.5975H166.191C163.07 39.5975 160.129 38.3736 157.911 36.154C155.696 33.9344 154.458 30.9777 154.428 27.8291V27.8097L154.433 27.8152Z" fill="white"/><path d="M139.727 21.4199H129.839V49.8965H139.727V21.4199Z" fill="#C8D3FE"/><path d="M139.727 5.74994H129.839V15.7715H139.727V5.74994Z" fill="white"/><path d="M113.842 5.74994H103.953V49.8973H113.842V5.74994Z" fill="#C8D3FE"/><path d="M123.69 5.74994H113.802V15.6825H114.419C119.539 15.6825 123.69 11.5131 123.69 6.3702V5.74994Z" fill="white"/><path d="M123.69 21.4199H113.802V31.3525H114.419C119.539 31.3525 123.69 27.1831 123.69 22.0402V21.4199Z" fill="white"/><path d="M97.7506 21.4199H87.8621V49.8965H97.7506V21.4199Z" fill="#C8D3FE"/><path d="M97.7506 5.74994H87.8621V15.7715H97.7506V5.74994Z" fill="white"/><path d="M82.3215 27.8236C82.3215 15.6325 72.4828 5.74994 60.3457 5.74994V49.8973C72.4828 49.8973 82.3215 40.0148 82.3215 27.8236Z" fill="white"/><path d="M60.3493 5.74994H50.4607V49.8973H60.3493V5.74994Z" fill="#C8D3FE"/><path d="M32.4353 0H13.7548V5.51842H32.4353V0Z" fill="white"/><path d="M23.0999 5.41325C10.8105 5.41325 0.85 15.4182 0.85 27.7623H45.3499C45.3499 15.4182 35.3893 5.41325 23.0999 5.41325Z" fill="#C8D3FE"/><path d="M33.318 33.823C32.814 34.6658 32.202 35.4501 31.4904 36.1566C29.2446 38.3929 26.265 39.6251 23.0999 39.6251C19.9376 39.6251 16.958 38.3929 14.7095 36.1566C12.4637 33.9203 11.2121 30.9414 11.1816 27.7677V27.7594H0.85C0.85 27.7594 0.85 27.7622 0.85 27.7649C0.85 27.7983 0.85 27.8317 0.85 27.8651C0.963534 40.1091 10.8798 50 23.0972 50C33.2543 50 41.8192 43.1632 44.4859 33.8202H33.3152L33.318 33.823Z" fill="white"/></g><defs><clipPath id="edifice-assistance-wordmark-clip"><rect width="225" height="50" fill="white"/></clipPath></defs></svg>`;

// "?" help icon, right side of the launcher.
const EDIFICE_QUESTION_SVG = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g><path fill-rule="evenodd" clip-rule="evenodd" d="M12 3C7.02944 3 3 7.02944 3 12C3 16.9706 7.02944 21 12 21C16.9706 21 21 16.9706 21 12C21 7.02944 16.9706 3 12 3ZM1 12C1 5.92487 5.92487 1 12 1C18.0751 1 23 5.92487 23 12C23 18.0751 18.0751 23 12 23C5.92487 23 1 18.0751 1 12Z" fill="white"/><path fill-rule="evenodd" clip-rule="evenodd" d="M11.0315 8.4265C10.8469 8.66926 10.75 9.03749 10.75 9.44444C10.75 9.99673 10.3023 10.4444 9.75 10.4444C9.19772 10.4444 8.75 9.99673 8.75 9.44444C8.75 8.78195 8.89804 7.92796 9.43956 7.21586C10.0173 6.45616 10.9346 6 12.1646 6C13.5808 6 14.4858 6.7401 14.9221 7.65786C15.313 8.48011 15.3302 9.4426 15.1011 10.0856C14.8215 10.8705 14.2831 11.4933 13.9026 11.9335C13.8455 11.9995 13.792 12.0614 13.7434 12.1191C13.312 12.632 13.1646 12.9084 13.1646 13.213V14.3325C13.1646 14.8848 12.7169 15.3333 12.1646 15.3333C11.6124 15.3333 11.1646 14.8856 11.1646 14.3333V13.213C11.1646 12.1262 11.7696 11.3587 12.2129 10.8316C12.2824 10.749 12.3487 10.6711 12.4118 10.597C12.8045 10.1358 13.0721 9.82138 13.2171 9.41437C13.2614 9.29007 13.2875 8.87755 13.1159 8.51663C13.041 8.35912 12.9414 8.24051 12.8164 8.15879C12.6952 8.07954 12.497 8 12.1646 8C11.4699 8 11.1799 8.23134 11.0315 8.4265Z" fill="white"/><path d="M13.325 17.1667C13.325 17.719 12.8773 18.1667 12.325 18.1667C11.7727 18.1667 11.325 17.719 11.325 17.1667C11.325 16.6145 11.7727 16.1667 12.325 16.1667C12.8773 16.1667 13.325 16.6145 13.325 17.1667Z" fill="white"/></g></svg>`;

const EDIFICE_ASSISTANCE_BUTTON_ID = "edifice-assistance-button";
const EDIFICE_ASSISTANCE_BUTTON_STYLE_ID = "edifice-assistance-button-style";

module.directive("portal", [
  "$compile",
  "tracker",
  function ($compile, tracker) {
    return {
      restrict: "E",
      transclude: true,
      templateUrl: function (element, attributes) {
        const version =
          (window as any).springboardBuildDate || new Date().getTime();
        return attributes.templateUrl
          ? attributes.templateUrl + "?version=" + version
          : skin.portalTemplate + "?version=" + version;
      },
      compile: function (element, attributes, transclude) {
        // Initialize any configured tracker
        tracker.init();

        if (
          model.me.hasWorkflow(
            "fr.openent.chatbot.controller.ChatbotController|view"
          )
        ) {
          Behaviours.loadBehaviours("chatbot", function () {
            Behaviours.applicationsBehaviours.chatbot.chatbot.init();
          });
        }
        // Load the optional feature cantoo
        // Verification of the workflow rights
        if (
          model.me.hasWorkflow(
            "org.entcore.portal.controllers.PortalController|optionalFeatureCantoo"
          )
        ) {
          // Get the scriptPath of the script to load
          http()
            .get("/optionalFeature/cantoo")
            .done(function (data) {
              const script = document.createElement("script");
              script.src = data.scriptPath;
              script.async = true;

              // Load the script and append it to the body
              document.body.appendChild(script);
            });
        }

        // Add Zendesk Guide Widget
        addZendeskGuideWidget();

        $("html").addClass("portal-container");
        element
          .find("[logout]")
          .attr("href", "/auth/logout?callback=" + skin.logoutCallback);

        if (!attributes.templateUrl) {
          ui.setStyle(skin.theme);
        }

        Http.prototype.bind("disconnected", function () {
          window.location.href = "/";
        });

        return function postLink(
          scope,
          element,
          attributes,
          controller,
          transcludeFn
        ) {
          scope.template = template;
          scope.$$showInfoTipRgpdCookie = true;
          scope.goToMyAccount = () => {
            document.location.href = "/userbook/mon-compte";
            httpAxios.put("/userbook/preference/rgpdCookies", {
              showInfoTip: false,
            });
          };
          scope.closeBanner = () => {
            scope.$$showInfoTipRgpdCookie = false;
            httpAxios.put("/userbook/preference/rgpdCookies", {
              showInfoTip: false,
            });
          };
          // Force zendesk web widget to close when changing page
          scope.$on("$locationChangeStart", function (event, next, current) {
            if((window as any).zE) {
              (window as any).zE('webWidget', 'close');
            }
          });
          var bannerCode = `
					<div class="ode-theme-v1">
						<infotip
							name="showInfoTip"
							class="info"
							style="position:fixed; bottom:0; right:20px; width: 400px; z-index: 1000"
							save-preference-under="rgpdCookies"
							show-once="false"
							ng-show="$$showInfoTipRgpdCookie"
						>
							<p>
								<i18n>rgpd.cookies.banner.text1</i18n>
							</p>
							<div class="right-magnet">
								<button type="button" ng-click="goToMyAccount()" class="cancel">
									<i18n>rgpd.cookies.banner.button.consult</i18n>
								</button>
								<button type="button" ng-click="closeBanner()">
									<i18n>rgpd.cookies.banner.button.close</i18n>
								</button>
							</div>
						</infotip>
					</div>
				`;
          element.prepend($compile(bannerCode)(scope));
        };
      },
    };

    // Zendesk injects its own launcher button (#launcher). This app renders
    // its own launcher instead, so hide the native one.
    function injectEdificeAssistanceButtonStyles() {
      if (document.getElementById(EDIFICE_ASSISTANCE_BUTTON_STYLE_ID)) {
        return;
      }

      const style = document.createElement("style");
      style.id = EDIFICE_ASSISTANCE_BUTTON_STYLE_ID;
      style.textContent = `
        #launcher { display: none !important; }
        #${EDIFICE_ASSISTANCE_BUTTON_ID} {
          position: fixed;
          right: 24px;
          bottom: 24px;
          z-index: 8000;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 8px 8px 12px;
          color: #fff;
          cursor: pointer;
          background-color: #3030d1;
          border: none;
          border-radius: 999px;
          box-shadow: 0 4px 5px rgba(0, 0, 0, 0.18);
        }
        #${EDIFICE_ASSISTANCE_BUTTON_ID}:hover,
        #${EDIFICE_ASSISTANCE_BUTTON_ID}:focus-visible {
          box-shadow: 0 4px 10px rgba(0, 0, 0, 0.18);
        }
        #${EDIFICE_ASSISTANCE_BUTTON_ID} .edifice-assistance-button-logo {
          display: flex;
          align-items: center;
          height: 18px;
        }
        #${EDIFICE_ASSISTANCE_BUTTON_ID} .edifice-assistance-button-logo svg {
          display: block;
          height: 18px;
          width: auto;
        }
        #${EDIFICE_ASSISTANCE_BUTTON_ID} .edifice-assistance-button-divider {
          align-self: stretch;
          width: 1px;
          background-color: #fff;
          border-radius: 20px;
        }
        #${EDIFICE_ASSISTANCE_BUTTON_ID} .edifice-assistance-button-question {
          display: flex;
          width: 24px;
          height: 24px;
        }
      `;
      document.head.appendChild(style);
    }

    function createEdificeAssistanceButton(): HTMLButtonElement {
      const button = document.createElement("button");
      button.type = "button";
      button.id = EDIFICE_ASSISTANCE_BUTTON_ID;
      button.innerHTML = `
        <span class="edifice-assistance-button-logo">${EDIFICE_WORDMARK_SVG}</span>
        <span class="edifice-assistance-button-divider"></span>
        <span class="edifice-assistance-button-question">${EDIFICE_QUESTION_SVG}</span>
      `;
      button.addEventListener("click", () => {
        (window as any).zE("webWidget", "toggle");
      });
      return button;
    }

    function setEdificeAssistanceButtonCollapsed(
      button: HTMLButtonElement,
      collapsed: boolean
    ) {
      const logo = button.querySelector(".edifice-assistance-button-logo");
      if (logo) {
        logo.innerHTML = collapsed ? EDIFICE_MARK_SVG : EDIFICE_WORDMARK_SVG;
      }
    }

    // Add Zendesk Guide Widget
    function addZendeskGuideWedget() {
      http()
        .get("/zendeskGuide/config")
        .done(function (data) {
          // Add Zendesk Guide Widget if the data is not empty and key is present
          if (data && data.key) {
            // Create the script element
            const scriptZendesk = document.createElement("script");
            scriptZendesk.id = "ze-snippet";
            scriptZendesk.src = `https://static.zdassets.com/ekr/snippet.js?key=${data.key}`;

            document.body.appendChild(scriptZendesk).onload = () => {
              // Set the Zendesk Guide Widget settings language, currentLanguage is the language of the user choice
              if ((window as any).currentLanguage === "es") {
                (window as any).zE(function () {
                  (window as any).zE.setLocale("es-419");
                });
              } else {
                (window as any).zE(function () {
                  (window as any).zE.setLocale("fr");
                });
              }

              // Set the Zendesk Guide Widget settings labels if the module is not empty
              let locationHref = window.location.href;
              if (Object.keys(data.module).length > 0) {
                setZendeskLabels(data.module, locationHref);
              }

              // Set the Zendesk Guide Widget settings color and suppress contact form if the user has the right to see the support.
              // Color always matches EdificeAssistanceButton's background (theme) and its header banner (header).
              (window as any).zE("webWidget", "updateSettings", {
                webWidget: {
                  color: { theme: "#3030d1", header: "#738efc" },
                  zIndex: 8000,
                  contactForm: {
                    suppress: !model.me.hasWorkflow(
                      "net.atos.entng.support.controllers.DisplayController|view"
                    ),
                  },
                  helpCenter: {
                    messageButton: {
                      "*": "Assistance ENT",
                      "es-419": "Asistencia ENT",
                    },
                    originalArticleButton: (data.articleRedirectButton !== null && data.articleRedirectButton !== undefined) ? data.articleRedirectButton : true,
                  },
                },
              });

              // The native Zendesk launcher is hidden (see injectEdificeAssistanceButtonStyles):
              // EdificeAssistanceButton is rendered instead and drives the widget via 'toggle'.
              injectEdificeAssistanceButtonStyles();
              const assistanceButton = createEdificeAssistanceButton();
              document.body.appendChild(assistanceButton);

              // Collapse the launcher to its compact mark once the page scrolls. Some
              // layouts scroll an inner container instead of the window; scroll events
              // don't bubble, but a capture-phase listener on window still sees them
              // from any descendant, so read the scrollTop off whichever element scrolled.
              const getScrollTop = (target: EventTarget | null) =>
                target instanceof HTMLElement ? target.scrollTop : window.scrollY;

              const handleAssistanceButtonScroll = (event: Event) => {
                setEdificeAssistanceButtonCollapsed(
                  assistanceButton,
                  getScrollTop(event.target) > 5
                );
              };

              setEdificeAssistanceButtonCollapsed(
                assistanceButton,
                window.scrollY > 5
              );
              window.addEventListener(
                "scroll",
                handleAssistanceButtonScroll,
                true
              );

              // Hide the Zendesk Guide Widget and its launcher before printing
              window.addEventListener("beforeprint", () => {
                (window as any).zE("webWidget", "hide");
                assistanceButton.style.display = "none";
              });

              // Display Zendesk Guide Widget and its launcher back after printing has completed
              window.addEventListener("afterprint", () => {
                (window as any).zE("webWidget", "show");
                assistanceButton.style.display = "";
              });

              // Set the Zendesk Guide Widget to update the labels when the user opens the widget
              (window as any).zE("webWidget:on", "open", function () {
                // Detect if the user has changed the page to reset the labels
                if (
                  Object.keys(data.module).length > 0 &&
                  window.location.href !== locationHref
                ) {
                  setZendeskLabels(data.module, window.location.href);
                  locationHref = window.location.href;
                }

                // Check if user has the right to see the support to display the support button if the contact form is suppressed
                if (
                  model.me.hasWorkflow(
                    "net.atos.entng.support.controllers.DisplayController|view"
                  )
                ) {
                  (window as any).zE("webWidget", "updateSettings", {
                    webWidget: {
                      contactForm: {
                        suppress: false,
                      },
                    },
                  });
                }
              });

              (window as any).zE(
                "webWidget:on",
                "userEvent",
                function (ref: {
                  category: any;
                  action: any;
                  properties: any;
                }) {
                  var category = ref.category;
                  var action = ref.action;
                  var properties = ref.properties;

                  // Suppress the contact form and redirect to the support page if the user has the right to see the support and click on the support button
                  if (
                    action === "Contact Form Shown" &&
                    category === "Zendesk Web Widget" &&
                    properties &&
                    properties.name === "contact-form" &&
                    model.me.hasWorkflow(
                      "net.atos.entng.support.controllers.DisplayController|view"
                    )
                  ) {
                    (window as any).zE("webWidget", "updateSettings", {
                      webWidget: {
                        contactForm: {
                          suppress: true,
                        },
                      },
                    });
                    (window as any).zE('webWidget', 'close');
                    window.open("/support/tickets/new", "_blank");
                  }
                }
              );
            };
          }
        });
    }

    // Set the Zendesk Guide Widget settings labels
    function setZendeskLabels(dataModule, locationPathname) {
      // Split the location pathname to get the module label
      const modulePathnameSplit = locationPathname.split("/");
      let moduleLabel = "";

      let labels = "";

      // Get the data module from the data and check if the module has labels if not take the default value if exists
      if (
        dataModule.labels &&
        Object.keys(dataModule.labels).length > 0 &&
        modulePathnameSplit.length > 3
      ) {
        // Reformat the pathname with removing the id if exists
        for (let i = 3; i < modulePathnameSplit.length; i++) {
          if (
            modulePathnameSplit[i].length > 0 &&
            (modulePathnameSplit[i].match(/\d/) == null ||  ("viescolaire#" ===  modulePathnameSplit[3] && modulePathnameSplit[i].match(/\%20/) !== null))
          ) {
            if (moduleLabel.length === 0) {
              moduleLabel = modulePathnameSplit[i];
            } else {
              moduleLabel = moduleLabel + "/" + modulePathnameSplit[i];
            }
          }
        }

        // Check if the module has label in dataModule if not take the default value
        if (dataModule.labels.hasOwnProperty(moduleLabel)) {
          labels = dataModule.labels[moduleLabel];
        } else if (
          dataModule.default &&
          String(dataModule.default).length > 0
        ) {
          labels = dataModule.default;
        }
      } else if (dataModule.default && String(dataModule.default).length > 0) {
        labels = dataModule.default;
      }

      if(modulePathnameSplit && modulePathnameSplit.includes("formulaire#")) {
        (window as any).zE("webWidget", "updateSettings", {
          webWidget: {
            offset: {
              mobile: {
                horizontal: '70px',
                vertical: '0px'
              }
            }
          },
        });
      }

      // Check if label has tag ${adml} and replace it with the user role
      if(labels.includes("${adml}")) {
        if(Me.session.functions.ADMIN_LOCAL) {
          labels = labels.replace("${adml}", "adml");
        } else {
          labels = labels.replace("/${adml}", "");
        }
      }

      // Check if the label has a ${profile} tag and replace it with the user profile
      if (labels.includes("${profile}")) {
        labels = labels.replace("${profile}", profileTypes());
      }

      // Check if the user has a ${theme} tag and replace it with the theme
      if (labels.includes("${theme}")) {
        if (skin.is1D) {
          labels = labels.replace("${theme}", "1D");
        } else {
          labels = labels.replace("${theme}", "2D");
        }
      }

      // Check if the label is not empty and set the labels to the Zendesk Guide Widget
      if (labels.length > 0) {
        (window as any).zE("webWidget", "helpCenter:setSuggestions", {
          labels: [labels],
        });
      }
    }
  },
]);

module.directive("publicInfotip", [
  "$compile",
  "tracker",
  function ($compile, tracker) {
    return {
      restrict: "E",
      transclude: true,
      template: `
		<infotip
			name="showInfoTip"
			class="info"
			style="position:fixed; bottom:0; right:20px; width: 400px; z-index: 1000"
			save-preference-under="rgpdCookies"
			show-once="false"
			ng-show="$$showPublicInfoTipRgpdCookie">
			<p>
				<i18n>rgpd.cookies.banner.text2</i18n>
			</p>
			<div class="right-magnet">
				<button type="button" ng-click="closeBanner()">
					<i18n>rgpd.cookies.banner.button.close</i18n>
				</button>
			</div>
		</infotip>
		`,
      link: function (scope, element, attributes) {
        scope.template = template;
        scope.$$showPublicInfoTipRgpdCookie = false;
        var showInfoTip = window.localStorage.getItem("showInfoTip.cookies");
        if (!model.me && showInfoTip != "false") {
          scope.$$showPublicInfoTipRgpdCookie = true;
        }
        scope.closeBanner = () => {
          scope.$$showPublicInfoTipRgpdCookie = false;
          window.localStorage.setItem("showInfoTip.cookies", "false");
        };
      },
    };
  },
]);

module.directive("xiti", function () {
  return {
    restrict: "E",
    compile: function (element, attributes) {
      return function (scope) {
        jQuery.getScript("/xiti/public/js/directive.js", async function () {
          element.on("run.script", async function (event, url) {
            await window.xiti.run(url);
          });
          scope.$on("$destroy", function () {
            element.off();
          });
          await window.xiti.run();
        });
      };
    },
  };
});

module.directive("adminPortal", function () {
  skin.skin = "admin";
  skin.theme = "/public/admin/default/";
  return {
    restrict: "E",
    transclude: true,
    templateUrl: "/public/admin/portal.html",
    compile: function (element, attributes, transclude) {
      $("html").addClass("portal-container");
      $("[logout]").attr(
        "href",
        "/auth/logout?callback=" + skin.logoutCallback
      );
      http()
        .get("/userbook/preference/admin")
        .done(function (data) {
          var theme = data.preference ? JSON.parse(data.preference) : null;

          if (!theme || !theme.path) {
            ui.setStyle(skin.theme);
          } else {
            ui.setStyle("/public/admin/" + theme.path + "/");
          }
        })
        .error(function (error) {
          ui.setStyle(skin.theme);
        });
    },
  };
});

module.directive("portalStyles", function () {
  return {
    restrict: "EA",
    compile: function (element, attributes) {
      if (attributes.portalStyles != "false")
        $("html").addClass("portal-container");
      $("[logout]").attr(
        "href",
        "/auth/logout?callback=" + skin.logoutCallback
      );
      ui.setStyle(skin.theme);
    },
  };
});

module.directive("defaultStyles", function () {
  return {
    restrict: "EA",
    link: function (scope, element, attributes) {
      if (attributes.defaultStyles != "false")
        $("html").addClass("portal-container");
      ui.setStyle(skin.theme);
    },
  };
});

module.directive("skinSrc", function () {
  return {
    restrict: "A",
    scope: "&",
    link: function ($scope, $element, $attributes) {
      if (!$("#theme").attr("href")) {
        return;
      }
      var path = skin.basePath;
      $attributes.$observe("skinSrc", function () {
        if (
          $attributes.skinSrc.indexOf("http://") === -1 &&
          $attributes.skinSrc.indexOf("https://") === -1 &&
          $attributes.skinSrc.indexOf("/workspace/") === -1
        ) {
          $element.attr("src", path + $attributes.skinSrc);
        } else {
          $element.attr("src", $attributes.skinSrc);
        }
      });
    },
  };
});

module.directive("defaultSrc", function () {
  return {
    restrict: "A",
    scope: "&",
    link: function ($scope, $element, $attributes) {
      $element.bind("error", function () {
        if ($attributes.defaultSrc != undefined) {
          if (
            $attributes.defaultSrc.indexOf("http://") === -1 &&
            $attributes.defaultSrc.indexOf("https://") === -1 &&
            $attributes.defaultSrc.indexOf("/workspace/") === -1
          ) {
            $element.attr("src", skin.basePath + $attributes.defaultSrc);
          } else {
            $element.attr("src", $attributes.defaultSrc);
          }
          $attributes.defaultSrc = undefined;
        }
      });
    },
  };
});

module.directive("localizedClass", function () {
  return {
    restrict: "A",
    link: function ($scope, $attributes, $element) {
      $element.$addClass(currentLanguage);
    },
  };
});

module.directive("pullDownMenu", function () {
  return {
    restrict: "E",
    transclude: true,
    template: '<div class="pull-down-menu hide" ng-transclude></div>',
    controller: function ($scope) {},
  };
});

module.directive("pullDownOpener", function () {
  return {
    restrict: "E",
    require: "^pullDownMenu",
    transclude: true,
    template: '<div class="pull-down-opener" ng-transclude></div>',
    link: function (scope, element, attributes) {
      element.find(".pull-down-opener").on("click", function () {
        var container = element.parents(".pull-down-menu");
        if (container.hasClass("hide")) {
          setTimeout(function () {
            $("body").on("click.pulldown", function () {
              container.addClass("hide");
              $("body").unbind("click.pulldown");
            });
          }, 0);
          container.removeClass("hide");
        } else {
          $("body").unbind("click.pulldown");
          container.addClass("hide");
        }
      });
    },
  };
});

module.directive("pullDownContent", function () {
  return {
    restrict: "E",
    require: "^pullDownMenu",
    transclude: true,
    template:
      '<div class="wrapper"><div class="arrow"></div><div class="pull-down-content" ng-transclude></div></div>',
    link: function (scope, element, attributes) {},
  };
});

module.directive("topNotification", function () {
  return {
    restrict: "E",
    template:
      '<div class="notify-top">' +
      '<div class="notify-top-content" ng-bind-html="content"></div>' +
      '<div class="notify-top-actions">' +
      '<span ng-click="cancel()">[[doConfirm ? labels().cancel : labels().ok]]</span>' +
      '<span ng-click="ok()" ng-show="doConfirm">[[labels().confirm]]</span> ' +
      "</div>" +
      "</div>",
    scope: {
      trigger: "=",
      confirm: "=",
      content: "=",
      labels: "&",
    },
    link: function (scope, element, attributes) {
      element.css("display", "none");
      scope.doConfirm = false;
      scope.cancel = function () {
        scope.trigger = false;
      };
      scope.ok = function () {
        scope.trigger = false;
        scope.confirm();
      };
      if (!scope.labels()) {
        scope.labels = function () {
          return {
            confirm: lang.translate("confirm"),
            cancel: lang.translate("cancel"),
            ok: lang.translate("ok"),
          };
        };
      }
      scope.$watch("trigger", function (newVal) {
        if (newVal) element.slideDown();
        else element.slideUp();
      });
      scope.$watch("confirm", function (newVal) {
        scope.doConfirm = newVal ? true : false;
      });
    },
  };
});

module.directive("dropDownButton", function () {
  return {
    restrict: "E",
    transclude: "true",
    controller: ["$scope", function ($scope) {}],
    template:
      '<div class="drop-down-button hidden"><div ng-transclude></div></div>',
    link: function (scope, element, attributes) {
      element.on("click", ".opener", function () {
        element.find(".drop-down-button").removeClass("hidden");
        $(document).one("mousedown", function (e) {
          setTimeout(function () {
            element.find(".drop-down-button").addClass("hidden");
          }, 200);
        });
      });
    },
  };
});

module.directive("opts", function () {
  return {
    restrict: "E",
    require: "^dropDownButton",
    transclude: true,
    template: '<div class="options"><ul ng-transclude></ul></div>',
    link: function (scope, element, attributes) {
      element.on("click", "li", function () {
        element.parents(".drop-down-button").addClass("hidden");
      });
    },
  };
});

module.directive("loadingIcon", function () {
  return {
    restrict: "E",
    link: function ($scope, $element, $attributes) {
      var addImage = function () {
        if ($("#theme").length === 0) return;
        var loadingIllustrationPath =
          skin.basePath + "/img/icons/anim_loading_small.gif";
        $("<img>")
          .attr("src", loadingIllustrationPath)
          .attr("class", $attributes.class)
          .addClass("loading-icon")
          .appendTo($element);
      };
      if ($attributes.default === "loading") {
        addImage();
      }
      http().bind("request-started." + $attributes.request, function (e) {
        $element.find("img").remove();
        addImage();
      });

      if ($attributes.onlyLoadingIcon === undefined) {
        http().bind("request-ended." + $attributes.request, function (e) {
          var loadingDonePath =
            skin.basePath + "/img/icons/checkbox-checked.png";
          $element.find(".loading-icon").remove();
          $("<img>").attr("src", loadingDonePath).appendTo($element);
        });
      } else {
        http().bind("request-ended." + $attributes.request, function (e) {
          $element.find("img").remove();
        });
      }
    },
  };
});

module.directive("loadingPanel", function () {
  return {
    restrict: "A",
    link: function ($scope, $element, $attributes) {
      $attributes.$observe("loadingPanel", function (val) {
        http().bind(
          "request-started." + $attributes.loadingPanel,
          function (e) {
            var loadingIllustrationPath =
              skin.basePath + "/img/illustrations/loading.gif";
            if ($element.children(".loading-panel").length === 0) {
              $element.append(
                '<div class="loading-panel">' +
                  "<h1>" +
                  lang.translate("loading") +
                  "</h1>" +
                  '<img src="' +
                  loadingIllustrationPath +
                  '" />' +
                  "</div>"
              );
            }
          }
        );
        http().bind("request-ended." + $attributes.loadingPanel, function (e) {
          $element.find(".loading-panel").remove();
        });
      });
    },
  };
});

module.directive("behaviour", function () {
  return {
    restrict: "E",
    template: "<div ng-transclude></div>",
    replace: false,
    transclude: true,
    scope: {
      resource: "=",
    },
    link: function ($scope, $element, $attributes) {
      console.error(
        'This directive is deprecated. Please use "authorize" instead.'
      );
      if (!$attributes.name) {
        throw "Behaviour name is required";
      }
      var content = $element.children("div");
      $scope.$watch("resource", function (newVal) {
        var hide =
          ($scope.resource instanceof Array &&
            _.find($scope.resource, function (resource) {
              return (
                !resource.myRights ||
                resource.myRights[$attributes.name] === undefined
              );
            }) !== undefined) ||
          ($scope.resource instanceof Model &&
            (!$scope.resource.myRights ||
              $scope.resource.myRights[$attributes.name] === undefined));

        if (hide) {
          content.hide();
        } else {
          content.show();
        }
      });
    },
  };
});

module.directive("authorize", function () {
  return {
    restrict: "EA",
    link: function (scope, element, attributes) {
      if (attributes.name === undefined && attributes.authorize === undefined) {
        throw "Right name is required";
      }
      var content = element.children("div");

      var switchHide = function () {
        var resource = scope.$eval(attributes.resource);
        var name = attributes.name || attributes.authorize;
        var hide =
          (name &&
            resource instanceof Array &&
            _.find(resource, function (resource) {
              return (
                !resource.myRights || resource.myRights[name] === undefined
              );
            }) !== undefined) ||
          (resource instanceof Model &&
            (!resource.myRights || resource.myRights[name] === undefined));

        if (hide) {
          content.remove();
          element.hide();
        } else {
          element.append(content);
          element.show();
        }
      };

      attributes.$observe("name", switchHide);
      attributes.$observe("authorize", switchHide);
      scope.$watch(function () {
        return scope.$eval(attributes.resource);
      }, switchHide);
    },
  };
});

module.directive("drawingZone", function () {
  return function ($scope, $element, $attributes) {
    $element.addClass("drawing-zone");
  };
});

module.directive("resizable", function () {
  return {
    restrict: "A",
    link: function (scope, element, attributes) {
      ui.extendElement.resizable(element, {
        lock: {
          horizontal: element.attr("horizontal-resize-lock"),
          vertical: element.attr("vertical-resize-lock"),
        },
        thickness: attributes.resizeThickness
          ? parseInt(attributes.resizeThickness)
          : undefined,
        preserveRatio:
          attributes.preserveRatio && attributes.preserveRatio !== "false",
      });
    },
  };
});

/**
 * Make an element draggable with mouse drag or touch events
 * Use `draggable-prevent-scroll` attribute in addition to this directive to prevent the window be scrolled
 * when dragging near an edge.
 */
module.directive("draggable", function () {
  return {
    restrict: "A",
    link: function (scope, element, attributes) {
      if (attributes.draggable == "false" || attributes.native !== undefined) {
        return;
      }
      ui.extendElement.draggable(element, {
        mouseUp: function () {
          element.on("click", function () {
            scope.$parent.$eval(attributes.ngClick);
          });
        },
        noScroll: attributes.draggablePreventScroll !== undefined,
      });
    },
  };
});

module.directive("progressBar", function () {
  return {
    restrict: "E",
    scope: {
      max: "=",
      filled: "=",
      unit: "@",
    },
    template:
      '<div class="progress-bar">' +
      '<div class="filled" ng-style="{width: filledPercent + \'%\'}">[[filled]] <span translate content="[[unit]]"></span></div>[[max]] <span translate content="[[unit]]"></span>' +
      "</div>",
    link: function (scope, element, attributes) {
      scope.filledPercent = 0;

      function updateBar() {
        scope.filledPercent = (scope.filled * 100) / scope.max;

        if (scope.filledPercent < 10) {
          element.find(".filled").addClass("small");
        } else {
          element.find(".filled").removeClass("small");
        }
      }

      scope.$watch("filled", function (newVal) {
        updateBar();
      });

      scope.$watch("max", function (newVal) {
        updateBar();
      });
    },
  };
});
const getDatePickerFormat = (): string => {
  const keyFormat = "datepicker.format";
  const DEFAULT_FORMAT = "dd/mm/yyyy";
  return lang.translate(keyFormat) == keyFormat
    ? DEFAULT_FORMAT
    : lang.translate(keyFormat);
};
const getDatePickerMomentFormat = (): string => {
  return getDatePickerFormat().toUpperCase();
};
export interface DatepickerDelegate {
  onInit?: (args: { ngModel: any }) => void;
  onDestroy?: (args: { ngModel: any }) => void;
  onValidationChange?: (args: { valid: boolean }) => void;
}
class DatepickerController {
  private _started = false;
  constructor(private element) {}
  init(options: any) {
    if (this.element.datepicker) {
      const result = this.element.datepicker(options);
      this._started = true;
      return result;
    }
    throw "[DatepickerController.init] datepicker plugin is not ready";
  }
  hide() {
    if (this._started) this.element.datepicker("hide");
  }
  show() {
    if (this._started) this.element.datepicker("show");
  }
  setValue(formatted: string) {
    if (this._started) this.element.datepicker("setValue", formatted);
  }
  destroy() {
    if (this._started) this.element.datepicker("destroy");
    this._started = false;
  }
}
module.directive("datePicker", [
  "$compile",
  "$timeout",
  function ($compile, $timeout) {
    return {
      scope: {
        minDate: "=",
        ngModel: "=",
        ngChange: "&",
        datePickerDelegate: "=",
      },
      transclude: true,
      replace: true,
      restrict: "E",
      require: "ngModel",
      template: '<input ng-transclude type="text" ng-readonly="isreadonly"/>',
      link: function (scope, element, attributes, ngModel) {
        //
        scope.modelCtrl = ngModel;
        const getDelegate = () =>
          scope.datePickerDelegate as DatepickerDelegate;
        const onValidationChanged = () => {
          getDelegate() &&
            getDelegate().onValidationChange &&
            getDelegate().onValidationChange({ valid: ngModel.$valid });
        };
        scope.$watch("modelCtrl.$valid", () => onValidationChanged());
        scope.$on("$destroy", function () {
          getDelegate() &&
            getDelegate().onDestroy &&
            getDelegate().onDestroy({ ngModel });
        });
        getDelegate() &&
          getDelegate().onInit &&
          getDelegate().onInit({ ngModel });
        //
        const format = getDatePickerFormat();
        const momentFormat = getDatePickerMomentFormat();
        scope.isreadonly = !!attributes.readonly;
        //
        const controller = new DatepickerController(element);
        //string to moment
        const stringModelToMoment = (value: string) => {
          //parse strictly
          const parsed = moment(
            value,
            [
              "DD/MM/YYYY",
              "YYYY-MM-DD",
              "YYYY-MM-DD[T]HH:mm:ss.SSS[Z]",
              "YYYY-MM-DD[T]HH:mm:ss.SSS",
              "YYYY-MM-DD[T]HH:mm:ss",
            ],
            true
          );
          return parsed;
        };
        //model to view
        ngModel.$formatters.push((value) => {
          const inner = (value) => {
            if (typeof value == "string") return stringModelToMoment(value);
            else if (value instanceof Date) return moment(value);
            else if (typeof value == "object" && value.isValid)
              return value; //moment
            else return null;
          };
          const momResult = inner(value);
          if (momResult && momResult.isValid && momResult.isValid()) {
            setDatepickerValue(momResult);
            return momResult.format(momentFormat);
          }
          return "";
        });
        //view to model => if invalid return current model value
        const viewToMoment = (value: string) => {
          //parse from locale or from iso format
          if (value) return moment(value, [momentFormat, "YYYY-MM-DD"], true);
          else return null;
        };
        ngModel.$parsers.push((value) => {
          const momResult = viewToMoment(value);
          if (momResult && momResult.isValid && momResult.isValid()) {
            setDatepickerValue(momResult);
            return momResult.toDate();
          }
          return ngModel.$modelValue;
        });
        //validators
        ngModel.$validators.validDateMoment = function (modelValue, viewValue) {
          const momResult = viewToMoment(viewValue);
          if (!momResult || !momResult.isValid) return true;
          return momResult.isValid();
        };
        // set picker value
        const setDatepickerValue = (momentDate) => {
          if (momentDate && momentDate.isValid && momentDate.isValid()) {
            const formatted = momentDate.format(momentFormat);
            controller.setValue(formatted);
          }
        };
        //
        ngModel.$viewChangeListeners.push(() => {
          const minDate = scope.minDate;
          minDate && minDate.setHours(0, 0, 0, 0);
          if (minDate && ngModel.$modelValue < minDate) {
            setTimeout(() => {
              ngModel.$setViewValue(moment(minDate).format(momentFormat));
            });
          } else {
            setTimeout(() => {
              scope.$parent.$eval(scope.ngChange);
              scope.$parent.$apply();
            });
          }
        });
        //
        const triggerDateUpdate = () => {
          ngModel.$setViewValue(element.val());
        };
        //
        if (scope.minDate) {
          scope.$watch("minDate", function (newVal) {
            triggerDateUpdate();
          });
        }

        http()
          .loadScript("/" + infraPrefix + "/public/js/bootstrap-datepicker.js")
          .then(function () {
            const firstDay = moment
              .weekdays()
              .indexOf(moment.weekdays(true)[0]);
            controller
              .init({
                format: format,
                weekStart: firstDay,
                dates: {
                  months: moment.months(),
                  monthsShort: moment.monthsShort(),
                  days: moment.weekdays(),
                  daysShort: moment.weekdaysShort(),
                  daysMin: moment.weekdaysMin(),
                },
              })
              .on("changeDate", function () {
                triggerDateUpdate();
                controller.hide();
              });
            controller.hide();
          });

        const hideFunction = function (e) {
          if (
            e.originalEvent &&
            (element[0] === e.originalEvent.target ||
              $(".datepicker").find(e.originalEvent.target).length !== 0)
          ) {
            return;
          }
          controller.hide();
        };
        $("body, lightbox").on("click", hideFunction);
        $("body, lightbox").on("focusin", hideFunction);

        element.on("focus", function () {
          $(this)
            .parents("form")
            .on("submit", function () {
              controller.hide();
            });
          controller.show();
        });

        element.on("$destroy", function () {
          controller.hide();
        });
      },
    };
  },
]);

module.directive("datePickerIcon", function () {
  return {
    scope: {
      ngModel: "=",
      ngChange: "&",
    },
    replace: true,
    restrict: "E",
    template:
      '<div class="date-picker-icon"> <input type="text" class="hiddendatepickerform" style="visibility: hidden; width: 0px; height: 0px; float: inherit"/> <a ng-click="openDatepicker()"><i class="calendar"></i></a> </div>',
    link: function ($scope, $element, $attributes) {
      http()
        .loadScript("/" + infraPrefix + "/public/js/bootstrap-datepicker.js")
        .then(() => {
          const format = getDatePickerFormat();
          const momentFormat = getDatePickerMomentFormat();
          //
          const input_element = $element.find(".hiddendatepickerform");
          input_element.value = moment(new Date()).format(momentFormat);
          const firstDay = moment.weekdays().indexOf(moment.weekdays(true)[0]);
          input_element
            .datepicker({
              format: format,
              weekStart: firstDay,
              dates: {
                months: moment.months(),
                monthsShort: moment.monthsShort(),
                days: moment.weekdays(),
                daysShort: moment.weekdaysShort(),
                daysMin: moment.weekdaysMin(),
              },
            })
            .on("changeDate", function (event) {
              $scope.ngModel = event.date;
              $scope.$apply("ngModel");
              $(this).datepicker("hide");
              if (typeof $scope.ngChange === "function") {
                $scope.ngChange();
              }
            });

          input_element.datepicker("hide");

          $scope.openDatepicker = function () {
            input_element.datepicker("show");
          };
        });
    },
  };
});

module.directive("filters", function () {
  return {
    restrict: "E",
    template:
      '<div class="row line filters">' +
      '<div class="filters-icons">' +
      "<ul ng-transclude>" +
      "</ul></div>" +
      '</div><div class="row"></div> ',
    transclude: true,
    link: function (scope, element, attributes) {},
  };
});

module.directive("alphabetical", [
  "$parse",
  function ($parse) {
    return {
      restrict: "E",
      controller: [
        "$scope",
        function ($scope) {
          $scope.letters = [
            "A",
            "B",
            "C",
            "D",
            "E",
            "F",
            "G",
            "H",
            "I",
            "J",
            "K",
            "L",
            "M",
            "N",
            "O",
            "P",
            "Q",
            "R",
            "S",
            "T",
            "U",
            "V",
            "W",
            "X",
            "Y",
            "Z",
            "#",
          ];
          $scope.matchingElements = {};
          $scope.matching = function (letter) {
            return function (element) {
              return (
                element[$scope.title][0].toUpperCase() === letter ||
                (letter === "#" &&
                  element[$scope.title][0].toLowerCase() ===
                    element[$scope.title][0].toUpperCase())
              );
            };
          };

          $scope.updateElements = function () {
            $scope.letters.forEach(function (letter) {
              $scope.matchingElements[letter] = _.filter(
                $scope.collection($scope),
                function (element) {
                  return (
                    element[$scope.title][0].toUpperCase() === letter ||
                    (letter === "#" &&
                      element[$scope.title][0].toLowerCase() ===
                        element[$scope.title][0].toUpperCase())
                  );
                }
              );
            });
          };

          if (!$scope.display) {
            $scope.display = {};
          }
          $scope.display.pickLetter;
        },
      ],
      compile: function (element, attributes) {
        var iterator = attributes.list;
        var iteratorContent = element.html();
        iteratorContent = iteratorContent.replace(
          '<div class="item"',
          '<div ng-repeat="' +
            iterator +
            ' |filter: matching(letter)" class="item"'
        );
        element.html(
          '<lightbox class="letter-picker" show="display.pickLetter" on-close="display.pickLetter = false;">' +
            '<div ng-repeat="letter in letters"><h2 ng-click="viewLetter(letter)" class="cell" ng-class="{disabled: matchingElements[letter].length <= 0 }">[[letter]]</h2></div>' +
            "</lightbox>" +
            '<div ng-repeat="letter in letters">' +
            '<div ng-if="matchingElements[letter].length > 0" class="row">' +
            '<h1 class="letter-picker" ng-click="display.pickLetter = true;" id="alphabetical-[[letter]]">[[letter]]</h1><hr class="line" />' +
            '<div class="row">' +
            iteratorContent +
            "</div>" +
            '</div><div ng-if="matchingElements[letter].length > 0" class="row"></div>' +
            "</div>"
        );
        element.addClass("alphabetical");
        var match = iterator.match(
          /^\s*([\s\S]+?)\s+in\s+([\s\S]+?)(?:\s+as\s+([\s\S]+?))?(?:\s+track\s+by\s+([\s\S]+?))?\s*$/
        );
        var collection = match[2];
        return function (scope, element, attributes) {
          scope.title = attributes.title || "title";
          element.removeAttr("title");
          scope.collection = $parse(collection);
          scope.$watchCollection(collection, function (newVal) {
            scope.updateElements();
          });
          scope.updateElements();
          scope.viewLetter = function (letter) {
            document.getElementById("alphabetical-" + letter).scrollIntoView();
            scope.display.pickLetter = false;
          };
        };
      },
    };
  },
]);

module.directive("completeClick", [
  "$parse",
  function ($parse) {
    return {
      compile: function (selement, attributes) {
        var fn = $parse(attributes.completeClick);
        return function (scope, element, attributes) {
          element.on("click", function (event) {
            scope.$apply(function () {
              fn(scope, { $event: event });
            });
          });
        };
      },
    };
  },
]);

module.directive("dragstart", [
  "$parse",
  function ($parse) {
    return {
      restrict: "A",
      link: function (scope, element, attributes) {
        var dragStartFn = $parse(attributes.dragstart);
        var ngModel = $parse(attributes.ngModel);
        if (
          attributes.dragcondition !== undefined &&
          scope.$eval(attributes.dragcondition) === false
        ) {
          element.attr("draggable", "false");
          return;
        }

        element.attr("draggable", "true");
        element.attr("native", "");

        element.on("dragstart", function (event) {
          if (ngModel && ngModel(scope)) {
            try {
              event.originalEvent.dataTransfer.setData(
                "application/json",
                JSON.stringify(ngModel(scope))
              );
            } catch (e) {
              event.originalEvent.dataTransfer.setData(
                "Text",
                JSON.stringify(ngModel(scope))
              );
            }
          }
          if (attributes.dragstart === "") {
            return;
          }
          dragStartFn(scope, { $originalEvent: event.originalEvent });
        });

        element.on("$destroy", function () {
          element.off();
        });
      },
    };
  },
]);

module.directive("dragend", [
  "$parse",
  function ($parse) {
    return {
      restrict: "A",
      link: function (scope, element, attributes) {
        const dragEndFn = $parse(attributes.dragend);
        element.on("dragend", function (event) {
          if (attributes.dragend === "") {
            return;
          }
          dragEndFn(scope, { $originalEvent: event.originalEvent });
        });

        element.on("$destroy", function () {
          element.off();
        });
      },
    };
  },
]);

module.directive("dragdrop", [
  "$parse",
  function ($parse) {
    return {
      restrict: "A",
      link: function (scope, element, attributes) {
        var dropFn = $parse(attributes.dragdrop);
        var dropConditionFn = $parse(attributes.dropcondition);
        element.on("dragover", function (event) {
          if (
            attributes.dropcondition === undefined ||
            dropConditionFn(scope, { $originalEvent: event.originalEvent })
          ) {
            event.preventDefault();
            event.stopPropagation();
            scope.$eval(attributes.onDragover);
            element.addClass("droptarget");
          }
        });

        element.on("dragleave", function (event) {
          event.preventDefault();
          event.stopPropagation();
          element.removeClass("droptarget");
        });

        element.on("drop", function (event) {
          event.originalEvent.preventDefault();
          element.removeClass("droptarget");
          var item;
          try {
            item = JSON.parse(
              event.originalEvent.dataTransfer.getData("application/json")
            );
          } catch (e) {
            item = JSON.parse(event.originalEvent.dataTransfer.getData("Text"));
          }
          dropFn(scope, { $originalEvent: event.originalEvent, $item: item });
        });

        scope.$on("$destroy", function () {
          element.off();
        });
      },
    };
  },
]);

module.directive("dropFiles", [
  "$parse",
  function ($parse) {
    return {
      link: function (scope, element, attributes) {
        var ngModel = $parse(attributes.dropFiles);
        element.on("dragover", function (e) {
          e.preventDefault();
          scope.$eval(attributes.onDrag);
          element.addClass("droptarget");
        });

        element.on("dragleave", function (e) {
          e.preventDefault();
          scope.$eval(attributes.onLeave);
          element.removeClass("droptarget");
        });

        element.on("drop", function (e) {
          e.preventDefault();
          ngModel.assign(scope, e.originalEvent.dataTransfer.files);
          scope.$eval(attributes.onDrop);
          scope.$apply();
          element.removeClass("droptarget");
        });
      },
    };
  },
]);

module.directive("attachments", [
  "$parse",
  function ($parse) {
    return {
      scope: true,
      restrict: "E",
      templateUrl: "/assets/js/entcore/template/attachments.html",
      controller: [
        "$scope",
        function ($scope) {
          $scope.linker = {
            resource: {},
          };
          $scope.attachments = {
            me: model.me,
            display: {
              search: { text: "", application: {} },
              pickFile: false,
            },
            addAttachment: function (resource) {
              resource.provider = $scope.attachments.display.search.application;
              if ($scope.ngModel($scope) instanceof Array) {
                $scope.ngModel($scope).push(resource);
              } else {
                $scope.ngModel.assign($scope, [resource]);
              }
              $scope.attachments.display.pickFile = false;
            },
            removeAttachment: function (resource) {
              $scope.ngModel.assign(
                $scope,
                _.reject($scope.ngModel($scope), function (item) {
                  return item === resource;
                })
              );
            },
            attachmentsList: function () {
              $scope.list = $scope.ngModel($scope);
              return $scope.list;
            },
          };
        },
      ],
      link: function (scope, element, attributes) {
        scope.ngModel = $parse(attributes.ngModel);
        scope.attachments.onChange = function () {
          scope.$eval(attributes.onChange);
        };
        scope.apps = scope.$eval(attributes.apps);
        scope.$watch(
          function () {
            return scope.attachments.display.pickFile;
          },
          function (newVal) {
            if (newVal) {
              scope.attachments.loadApplicationResources(function () {
                scope.attachments.searchApplication();
                scope.attachments.display.search.text = " ";
                scope.$apply("attachments");
              });
            } else {
              scope.attachments.display.search.text = "";
            }
          },
          true
        );

        http()
          .get("/resources-applications")
          .done(function (apps) {
            scope.attachments.apps = _.filter(model.me.apps, function (app) {
              return (
                _.find(apps, function (match) {
                  return app.address.indexOf(match) !== -1 && app.icon;
                }) &&
                _.find(scope.apps, function (match) {
                  return app.address.indexOf(match) !== -1;
                })
              );
            });

            scope.attachments.display.search.application =
              scope.attachments.apps[0];
            scope.attachments.loadApplicationResources(function () {});

            scope.$apply("attachments");
          });

        scope.attachments.loadApplicationResources = function (cb) {
          if (!cb) {
            cb = function () {
              scope.attachments.display.searchApplication();
              scope.$apply("attachments");
            };
          }

          var split =
            scope.attachments.display.search.application.address.split("/");
          scope.prefix = split[split.length - 1];

          Behaviours.loadBehaviours(scope.prefix, function (appBehaviour) {
            appBehaviour.loadResources(cb);
            scope.attachments.addResource = appBehaviour.create;
          });
        };

        scope.attachments.searchApplication = function () {
          var split =
            scope.attachments.display.search.application.address.split("/");
          scope.prefix = split[split.length - 1];

          Behaviours.loadBehaviours(scope.prefix, function (appBehaviour) {
            scope.attachments.resources = _.filter(
              appBehaviour.resources,
              function (resource) {
                return (
                  scope.attachments.display.search.text !== "" &&
                  (lang
                    .removeAccents(resource.title.toLowerCase())
                    .indexOf(
                      lang
                        .removeAccents(scope.attachments.display.search.text)
                        .toLowerCase()
                    ) !== -1 ||
                    resource._id === scope.attachments.display.search.text)
                );
              }
            );
          });
        };

        scope.linker.createResource = function () {
          var split =
            scope.attachments.display.search.application.address.split("/");
          var prefix = split[split.length - 1];

          Behaviours.loadBehaviours(prefix, function (appBehaviour) {
            appBehaviour.create(
              scope.linker.resource,
              function (resources, newResource) {
                if (!(scope.ngModel(scope) instanceof Array)) {
                  scope.ngModel.assign(scope, []);
                }
                scope.attachments.display.pickFile = false;
                var resource = _.find(resources, function (resource) {
                  return resource._id === newResource._id;
                });
                resource.provider =
                  scope.attachments.display.search.application;
                scope.ngModel(scope).push(resource);
                scope.$apply();
              }
            );
          });
        };
      },
    };
  },
]);

module.directive("ngTouchstart", function () {
  return {
    restrict: "A",
    scope: true,
    link: function (scope, element, attributes) {
      element.on("touchstart", function () {
        scope.$eval(attributes["ngTouchstart"]);
      });

      if (attributes["ngTouchend"]) {
        $("body").on("touchend", function () {
          scope.$eval(attributes["ngTouchend"]);
        });
      }
    },
  };
});

module.directive("sidePanel", function () {
  return {
    restrict: "E",
    transclude: true,
    template:
      '<div class="opener"></div>' +
      '<div class="toggle">' +
      '<div class="content" ng-transclude></div>' +
      "</div>",
    link: function (scope, element, attributes) {
      element.addClass("hidden");
      element.children(".opener").on("click", function (e) {
        if (!element.hasClass("hidden")) {
          return;
        }
        element.removeClass("hidden");
        setTimeout(function () {
          $("body").on("click.switch-side-panel", function (e) {
            if (
              !element.children(".toggle").find(e.originalEvent.target).length
            ) {
              element.addClass("hidden");
              $("body").off("click.switch-side-panel");
            }
          });
        }, 0);
      });
    },
  };
});

module.directive("plus", function () {
  return {
    restrict: "E",
    transclude: true,
    template:
      "" +
      '<div class="opener">' +
      '<div class="plus"></div>' +
      '<div class="minus"></div>' +
      "</div>" +
      '<section class="toggle-buttons">' +
      '<div class="toggle" ng-transclude></div>' +
      "</div>",
    link: function (scope, element, attributes) {
      element.children(".toggle-buttons").addClass("hide");
      element.children(".opener").addClass("plus");
      element.children(".opener").on("click", function (e) {
        if (!element.children(".toggle-buttons").hasClass("hide")) {
          return;
        }
        element.children(".toggle-buttons").removeClass("hide");
        element.children(".opener").removeClass("plus").addClass("minus");
        setTimeout(function () {
          $("body").on("click.switch-plus-buttons", function (e) {
            //if(!(element.children('.toggle-buttons').find(e.originalEvent.target).length)){
            element.children(".toggle-buttons").addClass("hide");
            element.children(".opener").removeClass("minus").addClass("plus");
            $("body").off("click.switch-plus-buttons");
            //}
          });
        }, 0);
      });
    },
  };
});

module.directive("help", function () {
  var helpText;
  return {
    restrict: "E",
    scope: {},
    template:
      '<i class="navbar-help ic-help"></i>' +
      '<lightbox show="display.read" on-close="display.read = false"><div></div></lightbox>',
    link: async function (scope, element) {
      let helpPath = await skin.getHelpPath();
      scope.display = {};
      scope.helpPath = helpPath + "/application/" + appPrefix + "/";
      if (appPrefix === "." && window.location.pathname !== "/adapter") {
        scope.helpPath = helpPath + "/application/portal/";
      } else if (window.location.pathname === "/adapter") {
        scope.helpPath =
          helpPath +
          "/application/" +
          window.location.search.split("eliot=")[1].split("&")[0] +
          "/";
      } else if (window.location.pathname.includes("/directory/class-admin")) {
        scope.helpPath = helpPath + "/application/parametrage-de-la-classe/";
      } else if (
        window.location.pathname.includes("/userbook/mon-compte") ||
        window.location.pathname.includes("/timeline/preferencesView") ||
        window.location.pathname.includes("/timeline/historyView")
      ) {
        scope.helpPath = helpPath + "/application/userbook/";
      }

      var helpContent, burgerMenuElement, burgerButtonElement;

      var setHtml = function (content) {
        helpContent = $("<div>" + content + "</div>");
        // Swap ToC and introduction paragraphs
        helpContent.find("> p").prev().insertAfter(helpContent.find("> p"));
        helpContent.find("img").each(function (index, item) {
          $(item).attr("src", scope.helpPath + "../.." + $(item).attr("src"));
        });
        element
          .find("div.content > div[ng-transclude]")
          .html(helpContent.html());
        element.find("li a").on("click", function (e) {
          element.find(".section").slideUp();
          $("div#" + $(e.target).attr("href").split("#")[1]).slideDown();
        });
        element.find("div.paragraph a").on("click", function (e) {
          window.open($(e.target).closest("a").attr("href"), "_newtab");
        });
        element.find("li a").first().click();

        // Activate hamburger menu on responsive
        element
          .find("#TOC")
          .wrap('<div id="burger-menu" class="burger-menu"></div>');
        burgerMenuElement = element.find("#burger-menu");
        burgerMenuElement.prepend(
          '<button id="burger-button" class="burger-button"><i class="burger-icon"></i></button>'
        );
        burgerButtonElement = element.find("#burger-button");
        burgerButtonElement.click(function (e) {
          burgerMenuElement.toggleClass("active");
        });
        element.find("#TOC > ul li a").on("click", function (e) {
          burgerMenuElement.removeClass("active");
        });

        let bodyClick = function (event) {
          if (
            element.find("#TOC > ul").find(event.target).length == 0 &&
            burgerMenuElement.find(event.target).length == 0
          ) {
            burgerMenuElement.removeClass("active");
          }
        };
        $("body").on("click", bodyClick);
        scope.$on("$destroy", function () {
          $("body").off("click", bodyClick);
        });
        // end of hamburger

        scope.display.read = true;
        scope.$apply("display");
      };

      element.children("i.navbar-help").on("click", function () {
        if (helpText) {
          setHtml(helpText);
        } else {
          http()
            .get(scope.helpPath)
            .done(function (content) {
              helpText = content;
              setHtml(helpText);
            })
            .e404(function () {
              helpText =
                "<h2>" +
                lang.translate("help.notfound.title") +
                "</h2><p>" +
                lang.translate("help.notfound.text") +
                "</p>";
              setHtml(helpText);
            });
        }
      });
    },
  };
});

module.directive("stickToTop", function () {
  return {
    restrict: "EA",
    link: function (scope, element, attributes) {
      if (
        "noStickMobile" in attributes &&
        ui.breakpoints.checkMaxWidth("wideScreen")
      )
        return;
      var initialPosition = null;
      var scrollTop = $(window).scrollTop();
      var actualScrollTop = $(window).scrollTop();

      var animation = function () {
        element.addClass("scrolling");
        let hmHeight = $(".height-marker").height();
        if (hmHeight == null) hmHeight = 0;
        let scroll = actualScrollTop == null ? 0 : actualScrollTop;
        let currTop = element.offset().top;
        let nextTop = currTop + (scroll + hmHeight - currTop) / 20;
        element.offset({
          top: nextTop < 0 ? 0 : nextTop,
        });
        requestAnimationFrame(animation);
      };

      var scrolls = false;
      $(window).scroll(function () {
        if (!initialPosition) initialPosition = element.offset().top;
        actualScrollTop = $(window).scrollTop();
        let hmHeight = $(".height-marker").height();
        if (hmHeight == null) hmHeight = 0;

        if (actualScrollTop <= initialPosition - hmHeight) {
          actualScrollTop = initialPosition - hmHeight;
        }
        if (!scrolls) {
          animation();
        }
        scrolls = true;
      });
    },
  };
});

module.directive("floatingNavigation", function () {
  return {
    restrict: "E",
    replace: true,
    transclude: true,
    scope: {},
    template:
      '<nav class="vertical hash-magnet floating" stick-to-top>' +
      '<div class="previous arrow" ng-class="{ visible: step > 0 }"></div>' +
      '<div class="content" ng-transclude></div>' +
      '<div class="next arrow" ng-class="{ visible: step < stepsLength && stepsLength > 0 }"></div>' +
      "</nav>",
    link: function (scope, element, attributes) {
      var initialPosition;
      scope.step = 0;
      setTimeout(function () {
        initialPosition = element.offset();
        element.height(
          $(window).height() - parseInt(element.css("margin-bottom")) - 100
        );
        scope.stepsLength = parseInt(
          element.find(".content")[0].scrollHeight / element.height()
        );
      }, 800);
      element.find(".arrow.next").on("click", function () {
        scope.step++;
        scope.$apply();
        element.find(".content").animate(
          {
            scrollTop: element.height() * scope.step,
          },
          450
        );
      });
      element.find(".arrow.previous").on("click", function () {
        scope.step--;
        scope.$apply();
        element.find(".content").animate(
          {
            scrollTop: element.height() * scope.step,
          },
          450
        );
      });
    },
  };
});

module.directive("multiCombo", function () {
  return {
    restrict: "E",
    replace: false,
    scope: {
      title: "@",
      comboModel: "=",
      filteredModel: "=",
      searchOn: "@",
      orderBy: "@",
      filterModel: "&",
      searchPlaceholder: "@",
      maxSelected: "@",
      labels: "&",
      disable: "&",
      selectionEvent: "&",
      deselectionEvent: "&",
    },
    templateUrl: "/assets/js/entcore/template/multi-combo.html",
    controller: [
      "$scope",
      "$filter",
      "$timeout",
      function ($scope, $filter, $timeout) {
        /* Search input */
        $scope.search = {
          input: "",
          reset: function () {
            this.input = "";
          },
        };

        /* Combo box visibility */
        $scope.show = false;
        $scope.toggleVisibility = function () {
          $scope.show = !$scope.show;
          if ($scope.show) {
            $scope.addClickEvent();
            $scope.search.reset();
            $timeout(function () {
              $scope.setComboPosition();
            }, 1);
          }
        };

        /* Item list selection & filtering */
        if (!$scope.filteredModel || !($scope.filteredModel instanceof Array))
          $scope.filteredModel = [];

        $scope.isSelected = function (item) {
          return $scope.filteredModel.indexOf(item) >= 0;
        };

        $scope.toggleItem = function (item) {
          var idx = $scope.filteredModel.indexOf(item);
          if (idx >= 0) {
            $scope.filteredModel.splice(idx, 1);
            if ($scope.deselectionEvent() instanceof Function)
              $scope.deselectionEvent()();
          } else if (
            !$scope.maxSelected ||
            $scope.filteredModel.length < $scope.maxSelected
          ) {
            $scope.filteredModel.push(item);
            if ($scope.selectionEvent() instanceof Function)
              $scope.selectionEvent()();
          }
        };

        $scope.selectAll = function () {
          $scope.filteredModel.length = 0;
          for (var i = 0; i < $scope.filteredComboModel.length; i++) {
            $scope.filteredModel.push($scope.filteredComboModel[i]);
          }
          if ($scope.selectionEvent() instanceof Function)
            $scope.selectionEvent()();
        };

        $scope.deselectAll = function () {
          $scope.filteredModel.length = 0;
          if ($scope.deselectionEvent() instanceof Function)
            $scope.deselectionEvent()();
        };

        $scope.fairInclusion = function (anyString, challenger) {
          return (
            lang
              .removeAccents(anyString.toLowerCase())
              .indexOf(lang.removeAccents(challenger.toLowerCase())) >= 0
          );
        };

        $scope.filteringFun = function (item) {
          var precondition = $scope.filterModel()
            ? $scope.filterModel()(item)
            : true;
          if ($scope.searchOn && item instanceof Object)
            return (
              precondition &&
              $scope.fairInclusion(item[$scope.searchOn], $scope.search.input)
            );
          return (
            precondition && $scope.fairInclusion(item, $scope.search.input)
          );
        };

        /* Item display */
        $scope.display = function (item) {
          return item instanceof Object ? item.toString() : item;
        };

        /* Ensure that filtered elements are not obsolete */
        $scope.$watchCollection("comboModel", function () {
          if (!$scope.comboModel) {
            $scope.filteredModel = [];
            return;
          }

          for (var i = 0; i < $scope.filteredModel.length; i++) {
            var idx = $scope.comboModel.indexOf($scope.filteredModel[i]);
            if (idx < 0) {
              $scope.filteredModel.splice(idx, 1);
              i--;
            }
          }
        });
      },
    ],
    link: function (scope, element, attributes) {
      if (!attributes.comboModel || !attributes.filteredModel) {
        throw "[<multi-combo> directive] Error: combo-model & filtered-model attributes are required.";
      }

      /* Max n° of elements selected limit */
      scope.maxSelected = parseInt(scope.maxSelected);
      if (!isNaN(scope.maxSelected) && scope.maxSelected < 1) {
        throw "[<multi-combo> directive] Error: max-selected must be an integer greater than 0.";
      }

      /* Visibility mouse click event */
      scope.addClickEvent = function () {
        if (!scope.show) return;

        var timeId = new Date().getTime();
        $("body").on("click.multi-combo" + timeId, function (e) {
          if (!element.find(e.originalEvent.target).length) {
            scope.show = false;
            $("body").off("click.multi-combo" + timeId);
            scope.$apply();
          }
        });
      };

      /* Drop down position */
      scope.setComboPosition = function () {
        element.css("position", "relative");
        element
          .find(".multi-combo-root-panel")
          .css("top", element.find(".multi-combo-root-button").outerHeight());
      };
      scope.setComboPosition();
    },
  };
});

module.directive("slide", function () {
  return {
    restrict: "A",
    scope: false,
    link: function (scope, element, attributes) {
      scope.$watch(
        function () {
          return scope.$eval(attributes.slide);
        },
        function (newVal) {
          if (newVal) {
            element.slideDown();
          } else {
            element.slideUp();
          }
        }
      );

      if (!scope.$eval(attributes.slide)) {
        element.hide();
      }
    },
  };
});

module.directive("sideNav", function () {
  return {
    restrict: "AE",
    link: function (scope, element, attributes) {
      var body = $("body");
      $(".mobile-nav-opener").addClass("visible");
      var maxWidth = ui.breakpoints.tablette;
      var target = attributes.targetElement || ".navbar";

      element.addClass("side-nav");
      $("body").addClass("transition");

      var opener = $(".mobile-nav-opener");
      opener.on("click", function () {
        if (!element.hasClass("slide")) {
          element.addClass("slide");
          $("body").addClass("point-out");
        } else {
          element.removeClass("slide");
          $("body").removeClass("point-out");
        }
      });

      $("body").on("click", function (e) {
        if (
          element[0] === e.target ||
          element.find(e.target).length ||
          $(".mobile-nav-opener")[0] === e.target
        ) {
          return;
        }
        element.removeClass("slide");
        $("body").removeClass("point-out");
      });

      if (attributes.maxWidth) {
        maxWidth = parseInt(attributes.maxWidth);
      }
      function addRemoveEvents() {
        if (ui.breakpoints.checkMaxWidth(maxWidth)) {
          element.height($(window).height());

          if ($(".mobile-nav-opener").hasClass("visible")) {
            body.find(".application-title").addClass("move-right");
          }

          ui.extendElement.touchEvents(body, {
            exclude: ["longclick"],
            allowDefault: true,
          });

          ui.extendElement.touchEvents(element, {
            exclude: ["longclick"],
          });

          body.on("swipe-right", function () {
            element.addClass("slide");
          });
          element.on("swipe-left", function () {
            element.removeClass("slide");
            $("body").removeClass("point-out");
          });
        } else {
          element.height("auto");
        }
      }
      addRemoveEvents();
      $(window).on("resize", addRemoveEvents);

      scope.$on("$destroy", function () {
        $(".mobile-nav-opener").removeClass("visible");
        body.find(".application-title").removeClass("move-right");
      });
    },
  };
});

module.directive("appTitle", [
  "$compile",
  function ($compile) {
    return {
      restrict: "E",
      link: function (scope, element, attributes) {
        // element.addClass('zero-mobile');
        element.find("h1").addClass("application-title");

        function setHeader() {
          var header = $("app-title").html();
          var mobileheader = $("header.main .application-title");

          if (ui.breakpoints.checkMaxWidth("tablette")) {
            if (!mobileheader.length)
              $("header.main").append($compile(header)(scope));
          } else {
            mobileheader.remove();
          }
        }
        setHeader();
        $(window).on("resize", setHeader);

        scope.$on("$destroy", function () {
          $("body").find("header.main .application-title").remove();
        });
      },
    };
  },
]);

module.directive("microbox", [
  "$compile",
  function ($compile) {
    return {
      restrict: "E",
      compile: function (element, attributes, transclude) {
        var content = element.html();

        return function (scope, element, attributes) {
          var microtitle = lang.translate(attributes.microtitle);
          var closeBox = lang.translate(attributes.close);
          element.addClass("zero-mobile");

          function setBox(apply?) {
            if (ui.breakpoints.checkMaxWidth("tablette")) {
              if (!$(".microbox-wrapper").length) {
                //creer la box
                $("body").append(
                  '<div class="microbox-wrapper zero">' +
                    '<div class="microbox-content">' +
                    '<i class="close-2x"></i>' +
                    '<div class="microbox-material"></div>' +
                    '<button class="microbox-close">' +
                    closeBox +
                    "</button>" +
                    "</div></div>"
                );

                $(".microbox-material").html($compile(content)(scope));
                element.after(
                  '<button class="microbox">' + microtitle + "</button>"
                );

                $("button.microbox").on("click", function () {
                  if ($(".microbox-wrapper").hasClass("zero")) {
                    $(".microbox-wrapper").removeClass("zero");
                  }
                });

                $("button.microbox-close, .microbox-content i.close-2x").on(
                  "click",
                  function () {
                    if (!$(".microbox-wrapper").hasClass("zero")) {
                      $(".microbox-wrapper").addClass("zero");
                    }
                  }
                );

                if (apply) {
                  scope.$apply();
                }
              }
            } else {
              $(".microbox-wrapper").remove();
              $("button.microbox").remove();
            }
          }

          setBox();
          $(window).on("resize", function () {
            setBox(true);
          });

          scope.$on("$destroy", function () {
            $("body").find("button.microbox").remove();
            $("body").find(".microbox-content").remove();
          });
        };
      },
    };
  },
]);

module.directive("subtitle", function () {
  return {
    restrict: "A",
    scope: false,
    link: function (scope, element, attributes) {
      $("section.main").addClass("subtitle-push");

      scope.$on("$destroy", function () {
        $("section.main").removeClass("subtitle-push");
      });
    },
  };
});

module.directive("whereami", function () {
  return {
    restrict: "A",
    scope: false,
    link: function (scope, element, attributes) {
      element.addClass("whereami");
      var current = $("nav.side-nav a.selected").html();
      $("body").on("whereami.update", function () {
        element.html($("nav.side-nav a.selected").html());
      });
      element.html(current);
    },
  };
});

var checkToolDelay = (function () {
  var applyAllowed = true;

  return function checkApplication(scope) {
    if (applyAllowed) {
      applyAllowed = false;

      setTimeout(function () {
        scope.$apply();
        applyAllowed = true;
      }, 200);
    }
  };
})();

module.directive("checkTool", function () {
  return {
    restrict: "E",
    scope: {
      ngModel: "=",
      ngClick: "&",
      ngChange: "&",
    },
    template: '<div class="check-tool"><i class="check-status"></i></div>',
    link: function (scope, element, attributes) {
      element.on("click", function () {
        scope.ngModel = !scope.ngModel;
        checkToolDelay(scope);

        if (scope.ngModel) {
          element.addClass("selected");
        } else {
          element.removeClass("selected");
        }
        if (scope.ngClick) {
          scope.ngClick();
        }
        if (scope.ngChange) {
          scope.ngChange();
        }
        checkToolDelay(scope);
      });

      $("body").on("click", function (e) {
        if (
          $(e.target).parents(".check-tool, .toggle, .lightbox").length === 0 &&
          !$(e.target).is(".lightbox") &&
          e.target.nodeName !== "CHECK-TOOL" &&
          $("body").find(e.target).length !== 0
        ) {
          scope.ngModel = false;
          element.removeClass("selected");
          checkToolDelay(scope);
          if (scope.ngChange) {
            scope.ngChange();
            checkToolDelay(scope);
          }
        }
      });
    },
  };
});

module.directive("subtitle", function () {
  return {
    restrict: "A",
    scope: false,
    link: function (scope, element, attributes) {
      $("section.main").addClass("subtitle-push");

      scope.$on("$destroy", function () {
        $("section.main").removeClass("subtitle-push");
      });
    },
  };
});

module.directive("whereami", function () {
  //only on mailboxes
  return {
    restrict: "A",
    scope: false,
    link: function (scope, element, attributes) {
      var current = $("nav.side-nav a.selected").text();
      $("body").on("whereami.update", function () {
        element.text($("nav.side-nav a.selected").text());
      });
      element.text(current);
    },
  };
});

module.controller("Account", [
  "$scope",
  function ($scope) {
    $scope.nbNewMessages = 0;
    $scope.messagerieLink = "/zimbra/zimbra";
    $scope.me = model.me;
    $scope.rand = Math.random();
    $scope.skin = skin;
    $scope.lang = lang;
    $scope.currentLanguage = currentLanguage;
    $scope.refreshAvatar = function () {
      http()
        .get("/userbook/api/person", {}, { requestName: "refreshAvatar" })
        .done(function (result) {
          $scope.avatar = result.result["0"].photo;
          if (
            !$scope.avatar ||
            $scope.avatar === "no-avatar.jpg" ||
            $scope.avatar === "no-avatar.svg"
          ) {
            $scope.avatar = skin.basePath + "/img/illustrations/no-avatar.svg";
          }
          $scope.username = model.me.firstName;
          model.me.profiles = result.result["0"].type;
          $scope.$apply();
        });
    };
    $scope.goToMessagerie = function () {
      console.log($scope.messagerieLink);
      http()
        .get("/userbook/preference/zimbra")
        .done(function (data) {
          try {
            if (
              data.preference
                ? JSON.parse(data.preference)["modeExpert"] &&
                  model.me.hasWorkflow(
                    "fr.openent.zimbra.controllers.ZimbraController|preauth"
                  )
                : false
            ) {
              $scope.messagerieLink = "/zimbra/preauth";
              window.open($scope.messagerieLink);
            } else {
              $scope.messagerieLink = "/zimbra/zimbra";
              window.location.href =
                window.location.origin + $scope.messagerieLink;
            }
            console.log($scope.messagerieLink);
          } catch (e) {
            $scope.messagerieLink = "/zimbra/zimbra";
          }
        });
    };

    $scope.refreshMails = function () {
      if (
        model.me.hasWorkflow(
          "fr.openent.zimbra.controllers.ZimbraController|view"
        )
      ) {
        http()
          .get("/zimbra/count/INBOX", { unread: true })
          .done(function (nbMessages) {
            $scope.nbNewMessages = nbMessages.count;
            $scope.$apply("nbNewMessages");
          });
      } else {
        http()
          .get("/conversation/count/INBOX", { unread: true })
          .done(function (nbMessages) {
            $scope.nbNewMessages = nbMessages.count;
            $scope.$apply("nbNewMessages");
          });
      }
    };

    $scope.openApps = function (event) {
      if ($(window).width() <= 700) {
        event.preventDefault();
      }
    };

    http()
      .get("/directory/userbook/" + model.me.userId)
      .done(function (data) {
        model.me.userbook = data;
        $scope.$apply("me");
      });

    skin.listThemes(function (themes) {
      $scope.themes = themes;
      $scope.$apply("themes");
    });

    $scope.$root.$on("refreshMails", $scope.refreshMails);

    $scope.refreshMails();
    $scope.refreshAvatar();
    $scope.currentURL = window.location.href;
  },
]);

module.controller("Admin", [
  "$scope",
  function ($scope) {
    $scope.urls = [];
    http()
      .get("/admin-urls")
      .done(function (urls) {
        $scope.urls = urls;
        $scope.$apply("urls");
      });
    $scope.getHighlight = function (url) {
      return window.location.href.indexOf(url.url) >= 0;
    };
    $scope.orderUrls = function (url) {
      return !$scope.getHighlight(url) ? 1 : 0;
    };
    $scope.filterUrls = function (url) {
      return !url.allowed || !(url.allowed instanceof Array)
        ? true
        : _.find(model.me.functions, function (f) {
            return _.contains(url.allowed, f.code);
          });
    };

    $scope.scrollUp = ui.scrollToTop;
  },
]);

module.config([
  "$locationProvider",
  function ($locationProvider) {
    $locationProvider.hashPrefix("");
  },
]);

$(document).ready(function () {
  setTimeout(function () {
    //routing
    if (routes.routing) {
      module.config(routes.routing);
    }
    bootstrap(function () {
      RTE.addDirectives(module);
      if (window.entcore.ng.init) {
        window.entcore.ng.init(module);
      }
      model.build();

      lang.addDirectives(module);

      function start() {
        lang.addBundle("/i18n", function () {
          lang.addBundle("/" + appPrefix + "/i18n", function () {
            if (currentLanguage === "fr") {
              moment.locale(currentLanguage);
              moment.updateLocale(currentLanguage, frLocales);
            } else {
              moment.locale(currentLanguage);
            }
            angular.bootstrap($("html"), ["app"]);
            model.trigger("bootstrap");
            model.bootstrapped = true;
            model.sync();
          });
        });
      }
      http()
        .get(skin.basePath + "js/directives.js")
        .done((d) => {
          eval(d);

          if (typeof skin.addDirectives === "function") {
            skin.addDirectives(module, start);
          } else {
            start();
          }
        })
        .error(() => {
          start();
        });
    });
  }, 10);
});

module.controller("SearchPortal", [
  "$scope",
  function ($scope) {
    $scope.launchSearch = function (event) {
      var words = $scope.mysearch;
      if (event != "link") event.stopPropagation();
      if (event == "link" || event.keyCode == 13) {
        words = !words || words === "" ? " " : words;
        $scope.mysearch = "";
        window.location.href = "/searchengine#/" + words;
      }
    };
  },
]);
//===angular injector
export function injectIntoSelector(selector: string, domString: string) {
  $(document).ready(function () {
    const parent = angular.element(selector);
    parent.injector().invoke([
      "$compile",
      function ($compile) {
        const scope = parent.scope();
        const compiled = $compile(domString)(scope);
        parent.append(compiled);
      },
    ]);
  });
}
//=== ensure User has validated terms
module.directive("cguLightbox", [
  function () {
    return {
      restrict: "E",
      scope: true,
      templateUrl: `${template.viewPath}entcore/cgu-lightbox.html`,
      link: async function (scope, element, attributes) {
        scope.show = false;
        if (Me.session.needRevalidateTerms && !Me.session.deletePending) {
          // we need to wait portal bundle
          await Promise.all([
            idiom.addBundlePromise("/i18n"),
            idiom.addBundlePromise("/auth/i18n"),
          ]);
          //create lightbox
          scope.model = {
            accept: false,
          };
          const logout = "/auth/logout?callback=" + skin.logoutCallback;
          scope.title = idiom.translate("cgu.revalidate.title");
          scope.content = idiom.translate("cgu.revalidate.content");
          scope.userChartUrl = idiom.translate("auth.charter");
          scope.cguUrl = idiom.translate("cgu.file");
          scope.actionText = idiom.translate("cgu.revalidate.action");
          scope.show = true;
          scope.isDisabled = function () {
            return !scope.model.accept;
          };
          scope.logout = function () {
            window.location.href = logout;
          };
          scope.validate = async function () {
            await Me.revalidateTerms();
            scope.show = false;
            scope.$apply();
          };
          scope.$apply();
        } else {
          scope.show = false;
        }
      },
    };
  },
]);
// model.one("bootstrap", async () => {
// 	const shouldRevalidate = await Me.shouldRevalidate();
// 	if (shouldRevalidate) {
// 		injectIntoSelector('body', '<div class="ode-theme-v1"><cgu-lightbox></cgu-lightbox></div>');
// 	}
// })
module.directive("onEnter", function () {
  return function (scope, element, attrs) {
    element.bind("keydown keypress", function (event) {
      if (event.which === 13) {
        scope.$apply(function () {
          scope.$eval(attrs.onEnter);
        });
        event.preventDefault();
      }
    });
  };
});
//=== Global counter service for uniqueness
module.service("CounterService", [
  (function () {
    // CounterService should be defined in its own source file, instead of locally.
    var CounterService = function () {
      this.count = 1;
    };
    CounterService.prototype.increase = function () {
      return ++this.count;
    };
    return CounterService;
  })(),
]);
