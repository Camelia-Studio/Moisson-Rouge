(function () {

    angular.module('app', ['angular-locker']);

    AppCtrl.$inject = ['$http', '$timeout', 'locker'];
    function AppCtrl($http, $timeout, locker) {
        var vm = this;

        vm.simultaneous = locker.get('simultaneous', 1);
        vm.query = '';
        vm.copied = false;
        vm.sorting = locker.get('sorting', 0);
        vm.saveData = locker.get('save');
        vm.displayOwnedMonsters = locker.get('displayOwnedMonsters', true);
        vm.displayFinishedZones = locker.get('displayFinishedZones', true);
        vm.displayFinishedSteps = locker.get('displayFinishedSteps', true);

        vm.isOwned = function(monster) {
             if (!monster) return false;
             return monster.owned >= vm.simultaneous;
        };

        vm.saveMonster = function(monster, val) {
            vm.saveData = locker.get('save', []);
            if (vm.saveData.find(savedMonster => savedMonster[0] === monster.id)) {
                vm.saveData[vm.saveData.findIndex(savedMonster => savedMonster[0] === monster.id)][1] = monster.owned;
            } else {
                vm.saveData.push([monster.id, monster.owned]);
            }

            locker.put('save', vm.saveData);
        };

        vm.increase = function(monster) {
            monster.owned++;
            vm.saveMonster(monster);
        };

        vm.decrease = function(monster) {
            if(monster.owned > 0) {
                monster.owned--;
            }
            vm.saveMonster(monster);
        };

        vm.saveSimultaneous = function () {
            if (!vm.simultaneous || vm.simultaneous < 1) return;
            locker.put('simultaneous', vm.simultaneous);
        };

        vm.changeSimultaneous = function (delta) {
            vm.simultaneous = Math.max(1, (+vm.simultaneous || 1) + delta);
            vm.saveSimultaneous();
        };

        // Recherche par nom, insensible à la casse et aux accents.
        function normalize(text) {
            return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        }

        vm.matches = function (monster) {
            if (!vm.query) return true;
            return normalize(monster.name).indexOf(normalize(vm.query)) >= 0;
        };

        // Recherche de zone par nom (vue Zones uniquement).
        vm.zoneQuery = '';

        vm.zoneMatches = function (zone) {
            if (!vm.zoneQuery) return true;
            return normalize(zone).indexOf(normalize(vm.zoneQuery)) >= 0;
        };

        vm.hasZoneMatch = function () {
            return Object.keys(vm.zones || {}).some(vm.zoneMatches);
        };

        vm.openDialog = function (id) {
            var dialog = document.getElementById(id);
            if (dialog && !dialog.open) dialog.showModal();
        };

        vm.closeDialog = function (event) {
            var dialog = event.currentTarget.closest('dialog');
            if (dialog && dialog.open) dialog.close();
        };

        vm.copySave = function () {
            var input = document.getElementById('inputSave');
            var done = function () {
                vm.copied = true;
                $timeout(function () { vm.copied = false; }, 1500);
            };

            if (navigator.clipboard) {
                navigator.clipboard.writeText(input.value).then(function () { $timeout(done); });
            } else {
                input.select();
                document.execCommand('copy');
                done();
            }
        };

        // Un clic sur le fond assombri ferme le dialogue.
        Array.prototype.forEach.call(document.querySelectorAll('dialog'), function (dialog) {
            dialog.addEventListener('click', function (event) {
                if (event.target === dialog) dialog.close();
            });
        });

        vm.owned = function(type, zone, step) {
            if (!vm.monsters) return '?';

            return vm.monsters.reduce(function(total, monster) {
                if (
                    (type && monster.type !== type) ||
                    (zone && (monster.zones || []).indexOf(zone) < 0) ||
                    (step && monster.step !== +step)
                ) {
                    return total;
                }

                return total + Math.min(monster.owned, vm.simultaneous);
            }, 0);
        };

        vm.ownedPercentage = function(type, zone, step) {
            const total = vm.total(type, zone, step);
            if (typeof total !== 'number' || total === 0) return 0;
            return Math.ceil(vm.owned(type, zone, step) * 100 / total);
        };

         vm.total = function(type, zone, step) {
            if (!vm.monsters) {
                return '?';
            }

            let base = vm.monsters.filter(function(monster) {
                if (type && monster.type !== type) return false;
                if (zone && !(monster.zones || []).includes(zone)) return false;
                if (step && monster.step !== +step) return false;
                return true;
            });

            return base.length * vm.simultaneous;
        };


        vm.load = function() {
            locker.put('save', vm.loadData.match(/\d+,\d+/gm).map(function(id) {
                return [+id.split(',')[0],+id.split(',')[1]];
            }));

            vm.saveData = locker.get('save');
        };

        // ---------- Import Metamob ----------
        vm.metamob = { quests: [], selected: null, error: '', result: '' };

        vm.metamobQuestLabel = function (quest) {
            return [quest.server, quest.character_name].filter(Boolean).join(' · ') +
                ' — étape ' + quest.current_step + ', ' + quest.parallel_quests +
                (quest.parallel_quests > 1 ? ' quêtes' : ' quête');
        };

        function readMetamobFile(file) {
            vm.metamob.quests = [];
            vm.metamob.selected = null;
            vm.metamob.error = '';
            vm.metamob.result = '';
            if (!file) return;

            var reader = new FileReader();
            reader.onload = function () {
                $timeout(function () {
                    try {
                        var data = JSON.parse(reader.result);
                        var quests = (data.quests || []).filter(function (quest) {
                            return quest.quest_type && quest.quest_type.slug === 'ocre' && Array.isArray(quest.monsters);
                        });
                        if (!quests.length) {
                            vm.metamob.error = 'Aucune quête du Dofus Ocre trouvée dans ce fichier.';
                            return;
                        }
                        vm.metamob.quests = quests;
                        vm.metamob.selected = quests[0];
                    } catch (e) {
                        vm.metamob.error = 'Ce fichier n\'est pas un export Metamob valide.';
                    }
                });
            };
            reader.onerror = function () {
                $timeout(function () { vm.metamob.error = 'Impossible de lire le fichier.'; });
            };
            reader.readAsText(file);
        }

        var metamobInput = document.getElementById('metamobFile');
        if (metamobInput) {
            metamobInput.addEventListener('change', function () {
                readMetamobFile(metamobInput.files[0]);
            });
        }

        vm.importMetamob = function () {
            var quest = vm.metamob.selected;
            if (!quest || !vm.monsters) return;

            // Index des quantités Metamob par nom normalisé (toutes langues).
            var quantities = {};
            quest.monsters.forEach(function (monster) {
                angular.forEach(monster.name, function (name) {
                    quantities[normalize(name)] = Math.max(0, +monster.quantity || 0);
                });
            });

            // Metamob remet à 0 les monstres des étapes déjà validées :
            // tout ce qui précède l'étape en cours est donc considéré comme complet.
            var parallel = Math.max(1, +quest.parallel_quests || 1);
            var currentStep = +quest.current_step || 1;

            var matched = 0;
            vm.monsters.forEach(function (monster) {
                var key = normalize(monster.name);
                var owned = quantities.hasOwnProperty(key) ? quantities[key] : 0;
                if (quantities.hasOwnProperty(key)) matched++;
                if (monster.step < currentStep) owned = Math.max(owned, parallel);
                monster.owned = owned;
            });

            vm.saveData = vm.monsters.map(function (monster) { return [monster.id, monster.owned]; });
            locker.put('save', vm.saveData);

            vm.simultaneous = parallel;
            vm.saveSimultaneous();

            vm.metamob.result = matched + ' monstres importés sur ' + vm.monsters.length +
                (currentStep > 1 ? ', étapes 1 à ' + (currentStep - 1) + ' marquées comme terminées.' : '.');
            vm.metamob.quests = [];
            vm.metamob.selected = null;
            if (metamobInput) metamobInput.value = '';
        };

        vm.toggleZone = function(zone) {
            var newVal = true;

            if (vm.owned(false, zone) == vm.total(false, zone)) {
                newVal = false;
            }

            vm.monsters.map(function(monster) {
                if ((monster.zones || []).indexOf(zone) >= 0) {
                    monster.owned = newVal ? vm.simultaneous : 0;
                    vm.saveMonster(monster);
                }
            });
        };

        vm.toggleStep = function(step) {
            var newVal = vm.simultaneous;

            if (vm.owned(false, false, step) == vm.total(false, false, step)) {
                newVal = 0;
            }

            vm.monsters.map(function(monster) {
                if (monster.step == step) {
                    monster.owned = newVal;
                    vm.saveMonster(monster);
                }
            });
        };

        vm.completedSteps = function() {
            if (!vm.monsters) {
                return '??';
            }

            return vm.monsters.map(function(monster) {
                return monster.step;
            }).sort().filter(function(step, index, steps) {
                return index == steps.indexOf(step);
            }).filter(function(step) {
                return vm.ownedPercentage(false, false, step) == 100;
            }).length;
        };

        vm.totalSteps = function() {
            if (!vm.steps) return '??';
            return Object.keys(vm.steps).filter(function(step) { return +step > 0; }).length;
        };

        vm.completedStepsPercentage = function() {
            var total = vm.totalSteps();
            if (typeof total !== 'number' || total === 0) return 0;
            return Math.ceil(vm.completedSteps() * 100 / total);
        };

        vm.chooseSorting = function(sorting) {
            vm.sorting = sorting;

            locker.put('sorting', sorting);
        };


        // ---------- Repli des blocs (zones / étapes) ----------
        // Un état mémorisé par vue ; une recherche en cours déplie tout pour montrer les résultats.
        var collapsed = {
            1: locker.get('collapsedZones', []),
            2: locker.get('collapsedSteps', [])
        };
        var collapsedKeys = { 1: 'collapsedZones', 2: 'collapsedSteps' };

        vm.isCollapsed = function(key) {
            if (vm.query || !collapsed[vm.sorting]) return false;
            return collapsed[vm.sorting].indexOf(String(key)) >= 0;
        };

        function saveCollapsed() {
            locker.put(collapsedKeys[vm.sorting], collapsed[vm.sorting]);
        }

        vm.toggleCollapsed = function(key) {
            var list = collapsed[vm.sorting];
            if (!list) return;
            key = String(key);
            var index = list.indexOf(key);
            if (index >= 0) list.splice(index, 1); else list.push(key);
            saveCollapsed();
        };

        vm.setAllCollapsed = function(value) {
            if (!collapsed[vm.sorting]) return;
            var groups = vm.sorting == 1 ? vm.zones : vm.steps;
            collapsed[vm.sorting] = value ? Object.keys(groups || {}) : [];
            saveCollapsed();
        };

        vm.toggleOwnedMonsters = function() {
            locker.put('displayOwnedMonsters', vm.displayOwnedMonsters);
        }

        vm.toggleFinishedZones = function() {
            locker.put('displayFinishedZones', vm.displayFinishedZones);
        }

        vm.toggleFinishedSteps = function() {
            locker.put('displayFinishedSteps', vm.displayFinishedSteps);
        }

        vm.adjustedTotal = function() {
            if (!vm.monsters) return '?';
            return vm.monsters.length * vm.simultaneous;
        };

        vm.monsterStatus = function(monster) {
            if (monster.owned >= vm.simultaneous) return 'complete'; // vert
            if (monster.owned > 0) return 'partial'; // orange
            return 'none'; // rien
        };

        vm.stepIsEmptyOrComplete = function(step) {
            const monstersInStep = vm.steps[step] || [];
            const owned = monstersInStep.reduce((acc, monster) => acc + monster.owned, 0);

            return owned === 0 || vm.owned(false, false, step) === vm.total(false, false, step);
        };

        // CORRECTION : Détermination stricte et propre si une zone possède tous ses monstres au max
        vm.zoneIsComplete = function(zone) {
            if (!vm.zones[zone]) return false;
            return vm.zones[zone].every(function(monster) {
                return monster.owned >= vm.simultaneous;
            });
        };

        // CORRECTION : Détermination stricte et propre si une étape possède tous ses monstres au max
        vm.stepIsComplete = function(step) {
            if (!vm.steps[step]) return false;
            return vm.steps[step].every(function(monster) {
                return monster.owned >= vm.simultaneous;
            });
        };

        // NOUVELLE FONCTION UTILITAIRE POUR TON HTML
        // Retourne TRUE si la zone doit être visible à l'écran
        vm.shouldShowZone = function(zone) {
            if (!vm.displayFinishedZones && vm.zoneIsComplete(zone)) {
                return false;
            }
            return true;
        };

        vm.resetAll = function() {
            if (confirm('Dernière chance !')) {
                locker.clean();

                vm.sorting = 0;
                vm.saveData = null;
                vm.displayOwnedMonsters = true;
                vm.displayFinishedZones = true;
                vm.displayFinishedSteps = true;
                collapsed[1] = [];
                collapsed[2] = [];
                vm.zones = {};
                vm.steps = [];
                vm.monsters = [];

                document.getElementById('saveModal').close();
            }
        };

        $http.get('monsters.json').then(function(res) {
            vm.monsters = res.data.filter(monster => monster.type === 'boss' || monster.type === 'archi');
            
            vm.monsters.forEach(monster => {
                monster.owned = vm.saveData?.find(el => el[0] === monster.id) ? vm.saveData.find(el => el[0] === monster.id)[1] : 0
            })

            vm.zones = {};
            vm.steps = {};

            angular.forEach(vm.monsters, function(monster) {
                angular.forEach(monster.zones, function(zone) {
                    if (angular.isUndefined(vm.zones[zone])) {
                        vm.zones[zone] = [];
                    }

                    vm.zones[zone].push(monster);
                });

                if (angular.isUndefined(vm.steps[monster.step])) {
                    vm.steps[monster.step] = [];
                }

                vm.steps[monster.step].push(monster);
            });
        });
    }

    angular.module('app')
        .controller('AppCtrl', AppCtrl);

}());