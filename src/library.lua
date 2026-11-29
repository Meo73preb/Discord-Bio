--[[
    Mate Cat Library 1.2 — bản trà đạo (lime)
    Giao diện Luau cho Roblox, dựng hoàn toàn bằng Instance (không cần ảnh).

    Chủ đề: trà thất. Nền mực xanh rêu, chữ giấy gạo, nhấn lime #C6F24E,
    điểm men nâu đất #E5A34B.

    Dùng nhanh:
        local Library = loadstring(game:HttpGet("https://meo-mate.site/Library"))()
        local window = Library:Window({ Title = "Trà Thất" })
        local tab = window:Tab("Trang chủ")
        tab:Button("Rót trà", function() window:Notify("Đã rót", "Mời ngồi.", 3) end)

    /Library trả về đúng tệp này dưới dạng text/plain; charset=utf-8.
]]

local Players = game:GetService("Players")
local UserInputService = game:GetService("UserInputService")
local TweenService = game:GetService("TweenService")

local Library = {}
Library.Version = "1.2"

local activeWindow
local GUI_NAME = "MateCatLibraryGui"
local NOTIFICATION_GUI_NAME = "MateCatLibraryNotifications"
local DEFAULT_THEME = Color3.fromRGB(198, 242, 78)
local DARK = Color3.fromRGB(7, 13, 9)
local PANEL = Color3.fromRGB(11, 20, 16)
local CONTROL = Color3.fromRGB(19, 36, 23)
local CONTROL_DARK = Color3.fromRGB(5, 10, 7)
local TEXT = Color3.fromRGB(238, 245, 228)
local MUTED_TEXT = Color3.fromRGB(166, 189, 162)

local function clamp(value, minimum, maximum)
    value = tonumber(value) or minimum
    return math.max(minimum, math.min(maximum, value))
end

local function safeCallback(window, callback, ...)
    if type(callback) ~= "function" then
        return
    end
    local ok, err = pcall(callback, ...)
    if not ok then
        local message = tostring(err)
        warn("[Mate Cat Library] callback error: " .. message)
        if window and not window.destroyed and type(window.Notify) == "function" then
            window:Notify("Callback error", message, 4)
        end
    end
end

local function newMaid()
    local maid = { tasks = {}, destroyed = false }

    function maid:_cleanupOne(resource)
        if resource == nil then
            return
        end
        local kind = typeof(resource)
        if type(resource) == "function" then
            pcall(resource)
        elseif type(resource) == "thread" then
            pcall(task.cancel, resource)
        elseif kind == "RBXScriptConnection" then
            pcall(function() resource:Disconnect() end)
        elseif kind == "Instance" then
            pcall(function() resource:Destroy() end)
        elseif type(resource) == "table" then
            if type(resource.Cleanup) == "function" then
                pcall(function() resource:Cleanup() end)
            elseif type(resource.Disconnect) == "function" then
                pcall(function() resource:Disconnect() end)
            elseif type(resource.Destroy) == "function" then
                pcall(function() resource:Destroy() end)
            end
        end
    end

    function maid:Add(resource)
        if resource == nil then
            return resource
        end
        if self.destroyed then
            self:_cleanupOne(resource)
        else
            table.insert(self.tasks, resource)
        end
        return resource
    end

    function maid:Remove(resource)
        for index = #self.tasks, 1, -1 do
            if self.tasks[index] == resource then
                table.remove(self.tasks, index)
                return true
            end
        end
        return false
    end

    function maid:Cleanup()
        if self.destroyed then
            return
        end
        self.destroyed = true
        for index = #self.tasks, 1, -1 do
            self:_cleanupOne(self.tasks[index])
            self.tasks[index] = nil
        end
    end

    return maid
end

local function create(className, properties, children)
    local instance = Instance.new(className)
    for property, value in pairs(properties or {}) do
        instance[property] = value
    end
    for _, child in ipairs(children or {}) do
        child.Parent = instance
    end
    return instance
end

local function makeCorner(radius)
    return create("UICorner", { CornerRadius = UDim.new(0, radius or 5) })
end

local function makeStroke(color, thickness)
    return create("UIStroke", { Color = color, Thickness = thickness or 1 })
end

local function getGuiContainer(config)
    if typeof(config.Parent) == "Instance" then
        return config.Parent
    end

    if config.UseCoreGui == true then
        local ok, coreGui = pcall(function()
            return game:GetService("CoreGui")
        end)
        if ok and coreGui then
            return coreGui
        end
        warn("[Mate Cat Library] CoreGui unavailable; using PlayerGui")
    end

    local player = Players.LocalPlayer
    if not player then
        error("Mate Cat Library must be required from a client (LocalPlayer is unavailable)", 3)
    end
    return player:WaitForChild("PlayerGui")
end

-- Supports mouse and touch. If onTap is supplied, it is called only for a short
-- press that did not move far enough to count as a drag.
local function makeDraggable(maid, dragObject, moveObject, onTap)
    local active = false
    local activeInput
    local startInputPosition
    local startGuiPosition
    local moved = false
    local dragThreshold = 6

    maid:Add(dragObject.InputBegan:Connect(function(input)
        local kind = input.UserInputType
        if kind ~= Enum.UserInputType.MouseButton1 and kind ~= Enum.UserInputType.Touch then
            return
        end
        active = true
        activeInput = input
        startInputPosition = input.Position
        startGuiPosition = moveObject.Position
        moved = false
    end))

    maid:Add(UserInputService.InputChanged:Connect(function(input)
        if not active then
            return
        end
        local isMouseMove = activeInput and activeInput.UserInputType == Enum.UserInputType.MouseButton1
            and input.UserInputType == Enum.UserInputType.MouseMovement
        local isMatchingTouch = activeInput and activeInput.UserInputType == Enum.UserInputType.Touch
            and input == activeInput
        if not isMouseMove and not isMatchingTouch then
            return
        end

        local delta = input.Position - startInputPosition
        if delta.Magnitude > dragThreshold then
            moved = true
        end
        moveObject.Position = UDim2.new(
            startGuiPosition.X.Scale,
            startGuiPosition.X.Offset + delta.X,
            startGuiPosition.Y.Scale,
            startGuiPosition.Y.Offset + delta.Y
        )
    end))

    maid:Add(UserInputService.InputEnded:Connect(function(input)
        if not active then
            return
        end
        local mouseEnded = activeInput and activeInput.UserInputType == Enum.UserInputType.MouseButton1
            and input.UserInputType == Enum.UserInputType.MouseButton1
        local touchEnded = activeInput and activeInput.UserInputType == Enum.UserInputType.Touch
            and input == activeInput
        if not mouseEnded and not touchEnded then
            return
        end
        active = false
        activeInput = nil
        if onTap and not moved then
            onTap()
        end
    end))
end

local function bindCanvasSize(maid, frame, layout, extraPadding)
    local function update()
        if frame.Parent then
            local contentSize = layout.AbsoluteContentSize
            frame.CanvasSize = UDim2.new(0, 0, 0, contentSize.Y + (extraPadding or 0))
        end
    end
    maid:Add(layout:GetPropertyChangedSignal("AbsoluteContentSize"):Connect(update))
    update()
    return update
end

local function createWindow(config)
    config = type(config) == "table" and config or {}
    local container = getGuiContainer(config)
    local theme = typeof(config.Color) == "Color3" and config.Color or DEFAULT_THEME
    local maid = newMaid()
    local notifications = {}

    local window = {
        Title = tostring(config.Title or "Mate Cat Library"),
        ThemeCol = theme,
        CurrentTab = nil,
        maid = maid,
        destroyed = false,
    }

    local screen = create("ScreenGui", {
        Name = GUI_NAME,
        ResetOnSpawn = false,
        ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
        DisplayOrder = tonumber(config.DisplayOrder) or 20,
        IgnoreGuiInset = config.IgnoreGuiInset == true,
    })
    screen.Parent = container
    window.gui = screen
    maid:Add(screen)

    local main = create("Frame", {
        Name = "Main",
        BackgroundColor3 = DARK,
        Size = UDim2.fromOffset(500, 350),
        Position = UDim2.new(0.5, 0, 0.5, 0),
        AnchorPoint = Vector2.new(0.5, 0.5),
        ClipsDescendants = true,
    }, { makeCorner(6), makeStroke(theme, 1) })
    main.Parent = screen
    window.main = main

    local function fitToViewport()
        if not main.Parent then
            return
        end
        local camera = workspace.CurrentCamera
        if not camera then
            return
        end
        local viewport = camera.ViewportSize
        local width = math.max(260, math.min(500, viewport.X - 24))
        local height = math.max(220, math.min(350, viewport.Y - 24))
        main.Size = UDim2.fromOffset(width, height)
    end
    fitToViewport()
    local camera = workspace.CurrentCamera
    if camera then
        maid:Add(camera:GetPropertyChangedSignal("ViewportSize"):Connect(fitToViewport))
    end
    maid:Add(workspace:GetPropertyChangedSignal("CurrentCamera"):Connect(function()
        local currentCamera = workspace.CurrentCamera
        if currentCamera then
            fitToViewport()
        end
    end))

    local top = create("Frame", {
        Name = "TopBar",
        BackgroundColor3 = Color3.fromRGB(7, 13, 9),
        Size = UDim2.new(1, 0, 0, 36),
        BorderSizePixel = 0,
    })
    top.Parent = main

    local titleLabel = create("TextLabel", {
        Name = "Title",
        BackgroundTransparency = 1,
        Position = UDim2.fromOffset(12, 0),
        Size = UDim2.new(1, -54, 1, 0),
        Text = window.Title,
        TextColor3 = theme,
        Font = Enum.Font.GothamBold,
        TextSize = 16,
        TextXAlignment = Enum.TextXAlignment.Left,
        TextTruncate = Enum.TextTruncate.AtEnd,
    })
    titleLabel.Parent = top

    local closeButton = create("TextButton", {
        Name = "CloseButton",
        BackgroundColor3 = Color3.fromRGB(27, 50, 34),
        Position = UDim2.new(1, -32, 0, 4),
        Size = UDim2.fromOffset(28, 28),
        Text = "×",
        TextColor3 = TEXT,
        Font = Enum.Font.GothamBold,
        TextSize = 20,
        AutoButtonColor = true,
    }, { makeCorner(4) })
    closeButton.Parent = top

    local accentLine = create("Frame", {
        BackgroundColor3 = theme,
        BorderSizePixel = 0,
        Position = UDim2.new(0, 0, 1, -1),
        Size = UDim2.new(1, 0, 0, 1),
    })
    accentLine.Parent = top
    makeDraggable(maid, top, main)

    local floatButton = create("TextButton", {
        Name = "OpenButton",
        BackgroundColor3 = Color3.fromRGB(5, 10, 7),
        Position = UDim2.fromOffset(12, 12),
        Size = UDim2.fromOffset(46, 46),
        Text = tostring(config.OpenButtonText or "M"),
        TextColor3 = theme,
        Font = Enum.Font.GothamBold,
        TextSize = 20,
        AutoButtonColor = false,
    }, { create("UICorner", { CornerRadius = UDim.new(1, 0) }), makeStroke(theme, 2) })
    floatButton.Parent = screen
    maid:Add(floatButton)
    makeDraggable(maid, floatButton, floatButton, function()
        if not window.destroyed then
            main.Visible = not main.Visible
        end
    end)

    local tabLayout = create("UIListLayout", {
        Padding = UDim.new(0, 3),
        SortOrder = Enum.SortOrder.LayoutOrder,
    })
    local tabContainer = create("ScrollingFrame", {
        Name = "Tabs",
        BackgroundTransparency = 1,
        Position = UDim2.fromOffset(0, 37),
        Size = UDim2.new(0, 125, 1, -37),
        CanvasSize = UDim2.new(),
        ScrollBarThickness = 2,
        ScrollBarImageColor3 = theme,
        BorderSizePixel = 0,
    }, { tabLayout, create("UIPadding", {
        PaddingTop = UDim.new(0, 7),
        PaddingLeft = UDim.new(0, 6),
        PaddingRight = UDim.new(0, 6),
    }) })
    tabContainer.Parent = main
    bindCanvasSize(maid, tabContainer, tabLayout, 8)

    local pageContainer = create("Frame", {
        Name = "Pages",
        BackgroundColor3 = PANEL,
        Position = UDim2.new(0, 125, 0, 37),
        Size = UDim2.new(1, -125, 1, -37),
        BorderSizePixel = 0,
    })
    pageContainer.Parent = main

    local notificationGui = create("ScreenGui", {
        Name = NOTIFICATION_GUI_NAME,
        ResetOnSpawn = false,
        ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
        DisplayOrder = (tonumber(config.DisplayOrder) or 20) + 1,
        IgnoreGuiInset = config.IgnoreGuiInset == true,
    })
    notificationGui.Parent = container
    maid:Add(notificationGui)

    local notificationLayout = create("UIListLayout", {
        Padding = UDim.new(0, 8),
        VerticalAlignment = Enum.VerticalAlignment.Top,
        HorizontalAlignment = Enum.HorizontalAlignment.Right,
        SortOrder = Enum.SortOrder.LayoutOrder,
    })
    local notificationContainer = create("Frame", {
        Name = "NotificationContainer",
        BackgroundTransparency = 1,
        Position = UDim2.new(1, -16, 0, 18),
        AnchorPoint = Vector2.new(1, 0),
        Size = UDim2.new(0, 300, 1, -36),
    }, { notificationLayout })
    notificationContainer.Parent = notificationGui

    local function removeNotification(record)
        if not record or record.removed then
            return
        end
        record.removed = true
        if record.thread then
            record.maid:Remove(record.thread)
            pcall(task.cancel, record.thread)
            record.thread = nil
        end
        record.maid:Cleanup()
        maid:Remove(record.maid)
        for index = #notifications, 1, -1 do
            if notifications[index] == record then
                table.remove(notifications, index)
                break
            end
        end
    end

    function window:Notify(title, description, duration)
        if self.destroyed then
            return
        end
        while #notifications >= 8 do
            removeNotification(notifications[1])
        end

        local cardMaid = newMaid()
        maid:Add(cardMaid)
        local card = create("Frame", {
            BackgroundColor3 = Color3.fromRGB(11, 23, 16),
            Size = UDim2.new(1, 0, 0, 62),
            LayoutOrder = #notifications + 1,
        }, {
            makeCorner(5), makeStroke(theme, 1),
            create("TextLabel", {
                BackgroundTransparency = 1,
                Position = UDim2.fromOffset(10, 5),
                Size = UDim2.new(1, -20, 0, 22),
                Text = tostring(title or "Thông báo"),
                TextColor3 = theme,
                Font = Enum.Font.GothamBold,
                TextSize = 15,
                TextXAlignment = Enum.TextXAlignment.Left,
                TextTruncate = Enum.TextTruncate.AtEnd,
            }),
            create("TextLabel", {
                BackgroundTransparency = 1,
                Position = UDim2.fromOffset(10, 28),
                Size = UDim2.new(1, -20, 0, 28),
                Text = tostring(description or ""),
                TextColor3 = MUTED_TEXT,
                Font = Enum.Font.Gotham,
                TextSize = 12,
                TextWrapped = true,
                TextXAlignment = Enum.TextXAlignment.Left,
                TextYAlignment = Enum.TextYAlignment.Top,
            }),
        })
        card.Parent = notificationContainer
        cardMaid:Add(card)
        local record = { maid = cardMaid, card = card, removed = false }
        table.insert(notifications, record)

        local waitDuration = math.max(0, tonumber(duration) or 3)
        record.thread = task.delay(waitDuration, function()
            record.thread = nil
            if not record.removed then
                cardMaid:Cleanup()
                maid:Remove(cardMaid)
                record.removed = true
                for index = #notifications, 1, -1 do
                    if notifications[index] == record then
                        table.remove(notifications, index)
                        break
                    end
                end
            end
        end)
        cardMaid:Add(record.thread)
    end

    function window:Show()
        if not self.destroyed then main.Visible = true end
    end

    function window:Hide()
        if not self.destroyed then main.Visible = false end
    end

    function window:Toggle()
        if not self.destroyed then main.Visible = not main.Visible end
    end

    function window:IsVisible()
        return not self.destroyed and main.Visible
    end

    maid:Add(closeButton.Activated:Connect(function()
        window:Destroy()
    end))

    local tabs = {}

    local function updateTabVisual(tab, selected)
        if tab.destroyed then
            return
        end
        tab.Button.BackgroundColor3 = selected and theme or Color3.fromRGB(21, 39, 27)
        tab.Button.TextColor3 = selected and Color3.fromRGB(5, 10, 7) or Color3.fromRGB(224, 234, 214)
        tab.Page.Visible = selected
    end

    local function selectTab(tab)
        if window.destroyed or tab.destroyed then
            return
        end
        if window.CurrentTab and window.CurrentTab ~= tab then
            updateTabVisual(window.CurrentTab, false)
        end
        window.CurrentTab = tab
        updateTabVisual(tab, true)
        tab.refreshPage()
    end

    function window:Tab(name)
        if self.destroyed then
            return nil
        end
        local tabMaid = newMaid()
        maid:Add(tabMaid)
        local tab = {
            destroyed = false,
            maid = tabMaid,
        }

        local tabButton = create("TextButton", {
            BackgroundColor3 = Color3.fromRGB(21, 39, 27),
            Size = UDim2.new(1, 0, 0, 31),
            Text = tostring(name or "Tab"),
            TextColor3 = Color3.fromRGB(224, 234, 214),
            Font = Enum.Font.Gotham,
            TextSize = 13,
            AutoButtonColor = false,
        }, { makeCorner(5) })
        tabButton.Parent = tabContainer
        tab.Button = tabButton

        local pageLayout = create("UIListLayout", {
            Padding = UDim.new(0, 7),
            HorizontalAlignment = Enum.HorizontalAlignment.Center,
            SortOrder = Enum.SortOrder.LayoutOrder,
        })
        local page = create("ScrollingFrame", {
            Name = tostring(name or "Tab") .. "Page",
            BackgroundTransparency = 1,
            Size = UDim2.new(1, 0, 1, 0),
            CanvasSize = UDim2.new(),
            ScrollBarThickness = 3,
            ScrollBarImageColor3 = theme,
            BorderSizePixel = 0,
            Visible = false,
        }, { pageLayout, create("UIPadding", {
            PaddingTop = UDim.new(0, 8),
            PaddingBottom = UDim.new(0, 8),
        }) })
        page.Parent = pageContainer
        tab.Page = page
        tab.refreshPage = bindCanvasSize(tabMaid, page, pageLayout, 16)
        tabMaid:Add(tabButton)
        tabMaid:Add(page)
        table.insert(tabs, tab)

        tabMaid:Add(tabButton.Activated:Connect(function()
            selectTab(tab)
        end))
        if not window.CurrentTab then
            selectTab(tab)
        end

        function tab:Destroy()
            if self.destroyed then
                return
            end
            self.destroyed = true
            local wasCurrent = window.CurrentTab == self
            if wasCurrent then
                window.CurrentTab = nil
            end
            tabMaid:Cleanup()
            maid:Remove(tabMaid)
            for index = #tabs, 1, -1 do
                if tabs[index] == self then
                    table.remove(tabs, index)
                    break
                end
            end
            if wasCurrent and not window.destroyed then
                for _, remaining in ipairs(tabs) do
                    if not remaining.destroyed then
                        selectTab(remaining)
                        break
                    end
                end
            end
        end

        local function addControlMaid()
            local controlMaid = newMaid()
            tabMaid:Add(controlMaid)
            return controlMaid
        end

        local function alive(controlMaid)
            return not window.destroyed and not tab.destroyed and not controlMaid.destroyed
        end

        function tab:Label(text)
            if not alive(tabMaid) then return nil end
            local section = create("Frame", {
                BackgroundTransparency = 1,
                Size = UDim2.new(1, -16, 0, 30),
            })
            local label = create("TextLabel", {
                BackgroundTransparency = 1,
                Size = UDim2.new(1, 0, 1, -5),
                Text = string.upper(tostring(text or "")),
                TextColor3 = theme,
                Font = Enum.Font.GothamBold,
                TextSize = 13,
                TextXAlignment = Enum.TextXAlignment.Left,
            })
            label.Parent = section
            local line = create("Frame", {
                BackgroundColor3 = theme,
                BorderSizePixel = 0,
                Position = UDim2.new(0, 0, 1, -2),
                Size = UDim2.new(1, 0, 0, 1),
            })
            line.Parent = section
            section.Parent = page
            tabMaid:Add(section)
            return {
                Set = function(_, value)
                    if not tab.destroyed and label.Parent then
                        label.Text = string.upper(tostring(value or ""))
                    end
                end,
                Destroy = function()
                    if section.Parent then section:Destroy() end
                    tabMaid:Remove(section)
                end,
            }
        end

        function tab:Button(text, callback)
            if not alive(tabMaid) then return nil end
            local controlMaid = addControlMaid()
            local button = create("TextButton", {
                BackgroundColor3 = CONTROL,
                Size = UDim2.new(1, -16, 0, 36),
                Text = tostring(text or "Button"),
                TextColor3 = TEXT,
                Font = Enum.Font.Gotham,
                TextSize = 14,
                AutoButtonColor = false,
            }, { makeCorner(5), makeStroke(Color3.fromRGB(44, 69, 48), 1) })
            button.Parent = page
            controlMaid:Add(button)
            local currentTween
            controlMaid:Add(function()
                if currentTween then
                    pcall(function() currentTween:Cancel() end)
                    currentTween = nil
                end
            end)
            controlMaid:Add(button.Activated:Connect(function()
                if not alive(controlMaid) then return end
                if currentTween then
                    pcall(function() currentTween:Cancel() end)
                end
                button.BackgroundColor3 = theme
                currentTween = TweenService:Create(button, TweenInfo.new(0.15), {
                    BackgroundColor3 = CONTROL,
                })
                currentTween:Play()
                safeCallback(window, callback)
            end))
            -- v1 returned the TextButton instance; keep that contract for callers.
            return button
        end

        function tab:Toggle(text, default, callback)
            if not alive(tabMaid) then return nil end
            local state = default == true
            local controlMaid = addControlMaid()
            local button = create("TextButton", {
                BackgroundColor3 = CONTROL,
                Size = UDim2.new(1, -16, 0, 36),
                Text = "",
                AutoButtonColor = false,
            }, { makeCorner(5), makeStroke(Color3.fromRGB(44, 69, 48), 1) })
            button.Parent = page
            create("TextLabel", {
                BackgroundTransparency = 1,
                Position = UDim2.fromOffset(10, 0),
                Size = UDim2.new(1, -52, 1, 0),
                Text = tostring(text or "Toggle"),
                TextColor3 = TEXT,
                Font = Enum.Font.Gotham,
                TextSize = 14,
                TextXAlignment = Enum.TextXAlignment.Left,
            }).Parent = button
            local indicator = create("Frame", {
                BackgroundColor3 = state and theme or Color3.fromRGB(42, 64, 48),
                Position = UDim2.new(1, -31, 0.5, -10),
                Size = UDim2.fromOffset(20, 20),
            }, { makeCorner(4) })
            indicator.Parent = button
            controlMaid:Add(button)

            local function setState(value, emit)
                if not alive(controlMaid) then return end
                local nextState = value == true
                local changed = nextState ~= state
                state = nextState
                indicator.BackgroundColor3 = state and theme or Color3.fromRGB(42, 64, 48)
                if changed and emit then safeCallback(window, callback, state) end
            end
            controlMaid:Add(button.Activated:Connect(function()
                setState(not state, true)
            end))

            return {
                Set = function(_, value) setState(value, true) end,
                Get = function() if not alive(controlMaid) then return nil end return state end,
                Destroy = function()
                    if controlMaid.destroyed then return end
                    controlMaid:Cleanup()
                    tabMaid:Remove(controlMaid)
                end,
            }
        end

        function tab:Dropdown(text, options, default, callback)
            if not alive(tabMaid) then return nil end
            options = type(options) == "table" and options or {}
            local selected
            local function contains(value)
                for _, option in ipairs(options) do
                    if option == value then return true end
                end
                return false
            end
            if contains(default) then
                selected = default
            else
                selected = options[1] or "Chưa chọn"
            end

            local expanded = false
            local controlMaid = addControlMaid()
            local root = create("Frame", {
                BackgroundColor3 = CONTROL,
                Size = UDim2.new(1, -16, 0, 36),
                ClipsDescendants = true,
            }, { makeCorner(5), makeStroke(Color3.fromRGB(44, 69, 48), 1) })
            root.Parent = page
            local header = create("TextButton", {
                BackgroundTransparency = 1,
                Size = UDim2.new(1, 0, 0, 35),
                Text = "",
                AutoButtonColor = false,
            })
            header.Parent = root
            create("TextLabel", {
                BackgroundTransparency = 1,
                Position = UDim2.fromOffset(10, 0),
                Size = UDim2.new(0.5, -10, 1, 0),
                Text = tostring(text or "Dropdown"),
                TextColor3 = TEXT,
                Font = Enum.Font.Gotham,
                TextSize = 14,
                TextXAlignment = Enum.TextXAlignment.Left,
                TextTruncate = Enum.TextTruncate.AtEnd,
            }).Parent = header
            local valueLabel = create("TextLabel", {
                BackgroundTransparency = 1,
                Position = UDim2.new(0.5, 0, 0, 0),
                Size = UDim2.new(0.5, -12, 1, 0),
                Text = tostring(selected),
                TextColor3 = theme,
                Font = Enum.Font.GothamBold,
                TextSize = 13,
                TextXAlignment = Enum.TextXAlignment.Right,
                TextTruncate = Enum.TextTruncate.AtEnd,
            })
            valueLabel.Parent = header
            local listLayout = create("UIListLayout", {
                Padding = UDim.new(0, 2),
                SortOrder = Enum.SortOrder.LayoutOrder,
            })
            local list = create("ScrollingFrame", {
                BackgroundColor3 = Color3.fromRGB(11, 23, 16),
                Position = UDim2.new(0, 5, 0, 40),
                Size = UDim2.new(1, -10, 0, 100),
                CanvasSize = UDim2.new(),
                ScrollBarThickness = 2,
                ScrollBarImageColor3 = theme,
                BorderSizePixel = 0,
            }, { listLayout, makeCorner(4) })
            list.Parent = root
            bindCanvasSize(controlMaid, list, listLayout, 2)
            controlMaid:Add(root)

            local itemButtons = {}
            local function render()
                for _, entry in ipairs(itemButtons) do
                    local isSelected = entry.value == selected
                    entry.button.BackgroundColor3 = isSelected and theme or Color3.fromRGB(18, 33, 23)
                    entry.button.TextColor3 = isSelected and Color3.fromRGB(5, 10, 7) or Color3.fromRGB(224, 234, 214)
                end
            end
            local function setExpanded(value)
                expanded = value == true
                root.Size = UDim2.new(1, -16, 0, expanded and 145 or 36)
            end
            local function choose(item, emit)
                if not alive(controlMaid) then return end
                local changed = item ~= selected
                selected = item
                valueLabel.Text = tostring(item)
                setExpanded(false)
                render()
                if changed and emit then safeCallback(window, callback, selected) end
            end
            local function renderOptions()
                for _, entry in ipairs(itemButtons) do
                    entry.button:Destroy()
                    controlMaid:Remove(entry.button)
                    controlMaid:Remove(entry.connection)
                end
                table.clear(itemButtons)
                for index, option in ipairs(options) do
                    local itemButton = create("TextButton", {
                        BackgroundColor3 = Color3.fromRGB(18, 33, 23),
                        Size = UDim2.new(1, 0, 0, 26),
                        Text = tostring(option),
                        TextColor3 = Color3.fromRGB(224, 234, 214),
                        Font = Enum.Font.Gotham,
                        TextSize = 13,
                        AutoButtonColor = false,
                        LayoutOrder = index,
                        TextTruncate = Enum.TextTruncate.AtEnd,
                    }, { makeCorner(3) })
                    itemButton.Parent = list
                    local connection = itemButton.Activated:Connect(function()
                        choose(option, true)
                    end)
                    controlMaid:Add(itemButton)
                    controlMaid:Add(connection)
                    table.insert(itemButtons, { value = option, button = itemButton, connection = connection })
                end
                render()
            end
            renderOptions()
            controlMaid:Add(header.Activated:Connect(function()
                if alive(controlMaid) then setExpanded(not expanded) end
            end))

            return {
                Set = function(_, value)
                    if alive(controlMaid) and contains(value) then choose(value, true) end
                end,
                Get = function()
                    if not alive(controlMaid) then return nil end
                    return selected
                end,
                SetOptions = function(_, newOptions, newDefault)
                    if not alive(controlMaid) then return end
                    options = type(newOptions) == "table" and newOptions or {}
                    if contains(selected) then
                        -- Keep current selection when still available.
                    elseif contains(newDefault) then
                        selected = newDefault
                    else
                        selected = options[1] or "Chưa chọn"
                    end
                    valueLabel.Text = tostring(selected)
                    renderOptions()
                end,
                Destroy = function()
                    if controlMaid.destroyed then return end
                    controlMaid:Cleanup()
                    tabMaid:Remove(controlMaid)
                end,
            }
        end

        function tab:Slider(text, minimum, maximum, default, callback, step)
            if not alive(tabMaid) then return nil end
            minimum = tonumber(minimum) or 0
            maximum = tonumber(maximum) or 100
            if maximum < minimum then minimum, maximum = maximum, minimum end
            if maximum == minimum then maximum = minimum + 1 end
            step = tonumber(step)
            if not step or step <= 0 then
                local integerRange = minimum % 1 == 0 and maximum % 1 == 0
                step = integerRange and 1 or 0.01
            end
            local decimals = 0
            local fraction = tostring(step):match("%.(%d+)")
            if fraction then decimals = math.min(#fraction, 6) end

            local function roundToStep(value)
                local steps = math.floor((value - minimum) / step + 0.5)
                local result = minimum + steps * step
                result = clamp(result, minimum, maximum)
                local multiplier = 10 ^ decimals
                return math.floor(result * multiplier + 0.5) / multiplier
            end
            local function formatValue(value)
                if decimals == 0 then return tostring(math.floor(value + 0.5)) end
                return string.format("%." .. tostring(decimals) .. "f", value)
            end

            local value = roundToStep(clamp(default, minimum, maximum))
            local sliding = false
            local activeTouch
            local lastEmittedValue = value
            local lastCallbackTime = 0
            local controlMaid = addControlMaid()
            local root = create("Frame", {
                BackgroundColor3 = CONTROL,
                Size = UDim2.new(1, -16, 0, 52),
            }, { makeCorner(5), makeStroke(Color3.fromRGB(44, 69, 48), 1) })
            root.Parent = page
            create("TextLabel", {
                BackgroundTransparency = 1,
                Position = UDim2.fromOffset(10, 0),
                Size = UDim2.new(1, -60, 0, 26),
                Text = tostring(text or "Slider"),
                TextColor3 = TEXT,
                Font = Enum.Font.Gotham,
                TextSize = 14,
                TextXAlignment = Enum.TextXAlignment.Left,
                TextTruncate = Enum.TextTruncate.AtEnd,
            }).Parent = root
            local valueBox = create("TextBox", {
                BackgroundColor3 = CONTROL_DARK,
                Position = UDim2.new(1, -50, 0, 3),
                Size = UDim2.fromOffset(40, 20),
                Text = formatValue(value),
                TextColor3 = theme,
                Font = Enum.Font.GothamBold,
                TextSize = 13,
                ClearTextOnFocus = false,
            }, { makeCorner(4) })
            valueBox.Parent = root
            local track = create("TextButton", {
                BackgroundColor3 = CONTROL_DARK,
                Position = UDim2.new(0, 10, 0, 34),
                Size = UDim2.new(1, -20, 0, 8),
                Text = "",
                AutoButtonColor = false,
            }, { create("UICorner", { CornerRadius = UDim.new(1, 0) }) })
            track.Parent = root
            local fill = create("Frame", {
                BackgroundColor3 = theme,
                Size = UDim2.new((value - minimum) / (maximum - minimum), 0, 1, 0),
            }, { create("UICorner", { CornerRadius = UDim.new(1, 0) }) })
            fill.Parent = track
            controlMaid:Add(root)

            local function emit(valueToEmit)
                if valueToEmit ~= lastEmittedValue then
                    lastEmittedValue = valueToEmit
                    lastCallbackTime = os.clock()
                    safeCallback(window, callback, valueToEmit)
                end
            end
            local function setValue(newValue, shouldEmit, forceEmit)
                if not alive(controlMaid) then return end
                local previous = value
                value = roundToStep(clamp(newValue, minimum, maximum))
                fill.Size = UDim2.new((value - minimum) / (maximum - minimum), 0, 1, 0)
                valueBox.Text = formatValue(value)
                if shouldEmit and value ~= previous then
                    if forceEmit or os.clock() - lastCallbackTime >= 1 / 30 then
                        emit(value)
                    end
                end
            end
            local function updateFromInput(input)
                if not alive(controlMaid) or track.AbsoluteSize.X <= 0 then return end
                local ratio = clamp((input.Position.X - track.AbsolutePosition.X) / track.AbsoluteSize.X, 0, 1)
                setValue(minimum + (maximum - minimum) * ratio, true, false)
            end
            controlMaid:Add(track.InputBegan:Connect(function(input)
                if input.UserInputType == Enum.UserInputType.MouseButton1 then
                    sliding = true
                    activeTouch = nil
                    updateFromInput(input)
                elseif input.UserInputType == Enum.UserInputType.Touch then
                    sliding = true
                    activeTouch = input
                    updateFromInput(input)
                end
            end))
            controlMaid:Add(UserInputService.InputChanged:Connect(function(input)
                if not sliding then return end
                if activeTouch then
                    if input == activeTouch then updateFromInput(input) end
                elseif input.UserInputType == Enum.UserInputType.MouseMovement then
                    updateFromInput(input)
                end
            end))
            controlMaid:Add(UserInputService.InputEnded:Connect(function(input)
                if not sliding then return end
                local mouseEnded = not activeTouch and input.UserInputType == Enum.UserInputType.MouseButton1
                local touchEnded = activeTouch and input == activeTouch
                if mouseEnded or touchEnded then
                    sliding = false
                    activeTouch = nil
                    emit(value)
                end
            end))
            controlMaid:Add(valueBox.FocusLost:Connect(function()
                if not alive(controlMaid) then return end
                local number = tonumber(valueBox.Text)
                if number then
                    setValue(number, true, true)
                    emit(value)
                else
                    valueBox.Text = formatValue(value)
                end
            end))

            return {
                Set = function(_, newValue)
                    if alive(controlMaid) then
                        setValue(newValue, true, true)
                        emit(value)
                    end
                end,
                Get = function()
                    if not alive(controlMaid) then return nil end
                    return value
                end,
                Destroy = function()
                    if controlMaid.destroyed then return end
                    controlMaid:Cleanup()
                    tabMaid:Remove(controlMaid)
                end,
            }
        end

        return tab
    end

    function window:Destroy()
        if self.destroyed then return end
        self.destroyed = true
        self.CurrentTab = nil
        self.maid:Cleanup()
        if activeWindow == self then activeWindow = nil end
    end

    activeWindow = window
    return window
end

function Library:Window(config)
    if activeWindow and not activeWindow.destroyed then
        activeWindow:Destroy()
    end
    return createWindow(config)
end

function Library:Notify(title, description, duration)
    if activeWindow and not activeWindow.destroyed then
        activeWindow:Notify(title, description, duration)
    end
end

function Library:GetActiveWindow()
    if activeWindow and not activeWindow.destroyed then
        return activeWindow
    end
    return nil
end

return Library
